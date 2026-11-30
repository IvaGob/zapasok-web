"""Checkout identity, execution locking, and recoverable local commits."""
import fcntl
import hashlib
import json
import os
import stat
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path

from ralph_config import read_json, safe_path


class Stop(RuntimeError):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def atomic_write(path, content, mode=0o600):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temp = path.parent / os.path.basename(temporary.name)
        try:
            os.fchmod(temporary.fileno(), mode)
            temporary.write(content)
            temporary.flush()
            os.fsync(temporary.fileno())
            os.replace(temp, path)
            directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        finally:
            temp.unlink(missing_ok=True)


def write_state(path, value):
    if path.is_symlink():
        raise Stop(f'Unexpected symlink: {path}')
    atomic_write(path, (json.dumps(value, ensure_ascii=True, indent=2) + '\n').encode())


class Checkout:
    def __init__(self, root):
        self.root = root
        if self.git('rev-parse', '--show-toplevel') != str(root):
            raise Stop('Repository root mismatch')
        self.common = self.git('rev-parse', '--path-format=absolute', '--git-common-dir')
        self.git_dir = self.git('rev-parse', '--absolute-git-dir')
        self.branch = self.git('rev-parse', '--symbolic-full-name', 'HEAD')
        if self.branch in ('refs/heads/main', 'refs/heads/master') or not self.branch.startswith('refs/heads/'):
            raise Stop('Create/switch to a feature branch first.')

    def git(self, *args, env=None, data=None, binary=False):
        env = {**(os.environ if env is None else env), 'GIT_NO_REPLACE_OBJECTS': '1'}
        proc = subprocess.run(['git', '-c', 'core.filemode=true', '--literal-pathspecs', *args],
                              cwd=self.root, env=env, input=data, stdout=subprocess.PIPE, check=True)
        return proc.stdout if binary else os.fsdecode(proc.stdout).rstrip('\n')

    @contextmanager
    def lock(self):
        path = safe_path(Path(self.common), 'ralph-controller.lock')
        with os.fdopen(os.open(path, os.O_CREAT | os.O_NOFOLLOW | os.O_RDWR, 0o600), 'a') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise Stop('Another controller is already running in this repository.') from exc
            yield

    def head(self):
        if self.git('rev-parse', '--symbolic-full-name', 'HEAD') != self.branch:
            raise Stop('Git branch changed during execution.')
        return self.git('rev-parse', 'HEAD')

    def assert_unstaged(self, head):
        if self.head() != head or self.git('diff', '--cached', '--name-only', head):
            raise Stop('Git HEAD/index changed outside controller; inspect manually.')
        self.assert_index_supported()

    def assert_index_supported(self):
        # Index flags can hide worktree changes. Refuse sparse or assumed-clean entries.
        entries = self.git('ls-files', '-v', '-z', binary=True).split(b'\0')
        for entry in entries:
            if entry and entry[:2] != b'H ':
                raise Stop('Unsupported Git index flags or unmerged paths; inspect manually.')
        for marker in ('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'):
            if (self.root / self.git('rev-parse', '--git-path', marker)).exists():
                raise Stop(f'Git operation in progress: {marker}')

    def paths(self, head):
        paths = set()
        for args in (('diff', '--name-only', '--no-renames', '--ignore-submodules=none', '-z', head),
                     ('ls-files', '--others', '--exclude-standard', '-z')):
            paths.update(os.fsdecode(p) for p in self.git(*args, binary=True).split(b'\0') if p)
        return paths

    def file_state(self, relative):
        path = safe_path(self.root, relative)
        try:
            mode = path.lstat().st_mode
        except FileNotFoundError:
            return None
        if not stat.S_ISREG(mode):
            raise Stop(f'Unexpected changed file type: {relative}')
        return [bool(mode & stat.S_IXUSR), digest(path.read_bytes())]

    def snapshot(self, head):
        return {name: self.file_state(name) for name in sorted(self.paths(head))}

    def identity(self, feature, task, head, revision):
        return {'feature': feature, 'task': task, 'head': head, 'branch': self.branch,
                'common': self.common, 'git_dir': self.git_dir, 'worktree': str(self.root),
                'revision': revision}

    def prepare(self, journal_path, identity, reviewed, bookkeeping, message, baselines, statistics=None):
        """Compute the exact intended tree in a disposable index."""
        head = identity['head']
        self.assert_unstaged(head)
        if self.snapshot(head) != reviewed:
            raise Stop('Verified and reviewed worktree changed before finalization.')
        with tempfile.TemporaryDirectory(dir=journal_path.parent) as directory:
            env = {**os.environ, 'GIT_INDEX_FILE': os.path.join(directory, 'index')}
            self.git('read-tree', head, env=env)
            if reviewed:
                self.git('add', '-A', '--', *reviewed, env=env)
            planned = {}
            for relative, content in bookkeeping.items():
                prior = self.file_state(relative)
                mode = '100755' if prior and prior[0] else '100644'
                oid = self.git('hash-object', '-w', '--path', relative, '--stdin',
                               env=env, data=content.encode())
                self.git('update-index', '--add', '--cacheinfo', mode, oid, relative, env=env)
                planned[relative] = {'before': prior, 'after': [mode == '100755', digest(content.encode())],
                                     'content': content}
            tree = self.git('write-tree', env=env)
            actual = set(filter(None, self.git('diff-tree', '--no-commit-id', '--name-only',
                                               '--no-renames', '-r', '-z', head, tree).split('\0')))
            if actual != reviewed.keys() | planned.keys():
                raise Stop('Prepared Git tree has unexpected paths or omitted reviewed changes.')
        self.assert_unstaged(head)
        if self.snapshot(head) != reviewed or any(self.file_state(p) != item['before'] for p, item in planned.items()):
            raise Stop('Worktree changed while preparing the finalization journal.')
        journal = {'identity': identity, 'reviewed': reviewed, 'bookkeeping': planned, 'message': message,
                   'baselines': baselines, 'tree': tree, 'original_tree': self.git('rev-parse', f'{head}^{{tree}}')}
        if statistics is not None:
            journal['statistics'] = statistics
        write_state(journal_path, journal)
        return journal

    def install_index(self, original_tree, tree, head, expected):
        index = Path(self.git('rev-parse', '--path-format=absolute', '--git-path', 'index'))
        lock = index.with_name(f'{index.name}.lock')
        if index.is_symlink():
            raise Stop('Unexpected symlink in Git index path.')
        with tempfile.TemporaryDirectory(dir=index.parent) as directory:
            temporary = Path(directory) / 'index'
            self.git('read-tree', tree, env={**os.environ, 'GIT_INDEX_FILE': str(temporary)})
            flags = os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_WRONLY
            with os.fdopen(os.open(lock, flags, 0o600), 'wb') as stream:
                try:
                    self.assert_index_supported()
                    if (self.head() != head or self.snapshot(head) != expected
                            or self.git('diff', '--cached', '--name-only', original_tree)):
                        raise Stop('Index or checkout changed before staging; no index replacement made.')
                    stream.write(temporary.read_bytes())
                    stream.flush()
                    os.fsync(stream.fileno())
                    os.replace(lock, index)
                except BaseException:
                    lock.unlink(missing_ok=True)
                    raise

    def finish(self, journal):
        """Finish only the reviewed tree, or recognize an already-published commit."""
        identity = journal['identity']
        head, tree = identity['head'], journal['tree']
        if identity != self.identity(identity['feature'], identity['task'], head, identity['revision']):
            raise Stop('Finalization journal belongs to another checkout or branch.')
        current = self.head()
        self.assert_index_supported()
        if current != head:
            commit = self.git('show', '-s', '--format=%P %T', current)
            if commit != f'{head} {tree}' or self.snapshot(current) or self.git('diff', '--cached', '--name-only', current):
                raise Stop('Finalization journal conflicts with Git or worktree changes; inspect manually.')
            return current

        index = self.git('write-tree')
        if index not in (journal['original_tree'], tree):
            raise Stop('Index differs from the original and intended trees; inspect manually.')
        reviewed = journal['reviewed']
        bookkeeping = journal['bookkeeping']
        changes = self.snapshot(head)
        if {p: value for p, value in changes.items() if p not in bookkeeping} != reviewed:
            raise Stop('Reviewed files changed since finalization was prepared.')
        for relative, item in bookkeeping.items():
            state = self.file_state(relative)
            if state not in (item['before'], item['after']):
                raise Stop(f'Bookkeeping changed since finalization was prepared: {relative}')
        for relative, item in bookkeeping.items():
            if self.file_state(relative) != item['after']:
                path = safe_path(self.root, relative)
                permissions = stat.S_IMODE(path.stat().st_mode) if path.exists() else 0o644
                atomic_write(path, item['content'].encode(), permissions)

        expected = {**reviewed, **{p: v['after'] for p, v in bookkeeping.items()}}
        if self.head() != head or self.snapshot(head) != expected or self.git('write-tree') != index:
            raise Stop('Git or worktree changed during finalization; inspect manually.')
        if index != tree:
            self.install_index(index, tree, head, expected)
        if self.git('write-tree') != tree or self.snapshot(head) != expected or self.head() != head:
            raise Stop('Staged tree or worktree differs from the finalization journal.')
        commit = self.git('commit-tree', tree, '-p', head, '-m', journal['message'])
        if self.head() != head or self.git('write-tree') != tree or self.snapshot(head) != expected:
            raise Stop('Git or worktree changed before publishing the commit.')
        self.git('update-ref', '-m', f'ralph: {identity["task"]}', self.branch, commit, head)
        if self.head() != commit or self.git('show', '-s', '--format=%P %T', commit) != f'{head} {tree}':
            raise Stop('Unexpected finalization result; journal preserved.')
        if self.snapshot(commit) or self.git('diff', '--cached', '--name-only', commit):
            raise Stop('Unexpected post-commit changes; journal preserved.')
        return commit


def load_state(path):
    if path.is_symlink():
        raise Stop(f'Unexpected symlink: {path}')
    if not path.exists():
        return None
    if not path.is_file():
        raise Stop(f'Expected a regular state file: {path}')
    value = read_json(path)
    if not isinstance(value, dict):
        raise Stop(f'Expected a state object: {path}')
    return value
