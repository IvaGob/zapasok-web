#!/usr/bin/env python3
"""Bounded, single-task Codex loop for the zapasOk foundation (Linux, Python 3.10+)."""
import argparse
import hashlib
import fcntl
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
SDD = ROOT / '.sdd'
CONFIG = SDD / 'config.json'
LINE = re.compile(r'^- \[([ xX])\] (T\d{3})\b[^\n]*', re.M)
ID = re.compile(r'\bT\d{3}\b')
class Stop(RuntimeError): pass
class Failed(Stop): pass

@dataclass
class Task:
    id: str
    done: bool
    text: str
    deps: tuple
    human: bool


def parse_tasks(text):
    matches = list(LINE.finditer(text))
    tasks, seen = [], set()
    for i, m in enumerate(matches):
        end = matches[i+1].start() if i+1 < len(matches) else len(text)
        block = text[m.start():end]
        block = re.split(r'\n## ', block, maxsplit=1)[0].strip()
        task_id = m[2]
        if task_id in seen: raise Stop(f'Duplicate task: {task_id}')
        pre = re.search(r'^\s*- Prerequisites\s*—\s*(.*)$', block, re.M)
        if not pre: raise Stop(f'Missing prerequisite line: {task_id}')
        deps = tuple(dict.fromkeys(ID.findall(pre[1])))
        if not set(deps) <= seen: raise Stop(f'Invalid prerequisite order: {task_id}: {deps}')
        tasks.append(Task(task_id, m[1].lower() == 'x', block, deps,
                          'Human approval required' in m[0]))
        seen.add(task_id)
    if not tasks: raise Stop('No task lines found')
    done = {t.id for t in tasks if t.done}
    for t in tasks:
        if t.done and not set(t.deps) <= done: raise Stop(f'Unchecked prerequisite for {t.id}')
    return tasks


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def changes():
    # Separate NUL-delimited listings avoid quoting and rename ambiguity.
    paths = set()
    for args in [('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
                 ('ls-files', '--others', '--exclude-standard', '-z')]:
        paths.update(filter(None, subprocess.check_output(['git', *args], cwd=ROOT).decode().split('\0')))
    return paths


def stamp(): return datetime.now(timezone.utc).isoformat(timespec='seconds')


def kill_group(proc):
    try: os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError: return
    try: proc.wait(timeout=5)
    except subprocess.TimeoutExpired: pass
    try: os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError: pass
    proc.wait()


def run(cmd, log, timeout, env=None, input_text=None, expected=0):
    print(f'[RUN] {" ".join(cmd)}  -> {log.name}', flush=True)
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open('w') as out:
        proc = subprocess.Popen(cmd, cwd=ROOT, env=env, stdin=subprocess.PIPE if input_text is not None else subprocess.DEVNULL,
                                stdout=out, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        try:
            proc.communicate(input_text, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            kill_group(proc)
            raise Failed(f'Timeout: {cmd}; see {log}') from exc
        except BaseException:
            kill_group(proc)
            raise
        finally:
            # Do not leave any children of this owned command running.
            kill_group(proc)
    rc = proc.returncode
    ok = rc == expected if isinstance(expected, int) else rc > 0
    if not ok: raise Failed(f'Exit {rc}, expected {expected}: {cmd}; see {log}')
    print(f'[ OK] exit {rc}', flush=True)
    return rc


class Scripts(HTMLParser):
    def __init__(self): super().__init__(); self.urls = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'script' and a.get('src'): self.urls.append(a['src'])


def smoke(script, port, directory, env):
    base = f'http://127.0.0.1:{port}/'
    path = directory / f'smoke-{script}.log'
    with path.open('w') as out:
        proc = subprocess.Popen(['npm', 'run', script, '--', '--host', '127.0.0.1', '--port', str(port), '--strictPort'],
                                cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            import socket
            # Avoid accepting a server owned by another process: require strict startup
            # and ensure this process remains alive while probing.
            deadline = time.monotonic() + 20
            last = None
            while time.monotonic() < deadline:
                if proc.poll() is not None: raise Failed(f'{script} exited: {path}')
                try:
                    with urlopen(base, timeout=3) as r: html = r.read().decode()
                    parser = Scripts(); parser.feed(html)
                    if not parser.urls: raise ValueError('No entry script in HTML')
                    for src in parser.urls:
                        url = urljoin(base, src)
                        if urlparse(url).netloc != urlparse(base).netloc: raise ValueError('External entry script')
                        with urlopen(url, timeout=3) as r:
                            mime = r.headers.get('Content-Type', '').lower(); body = r.read()
                            if not body or not ('javascript' in mime or 'ecmascript' in mime):
                                raise ValueError(f'Not JavaScript: {src} ({mime})')
                    time.sleep(.5)
                    if proc.poll() is not None: raise Failed(f'{script} exited: {path}')
                    print(f'[ OK] {script} HTML and JS on {port}', flush=True)
                    return
                except (OSError, ValueError) as e: last = e; time.sleep(.4)
            raise Failed(f'Smoke {script}: {last}; {path}')
        finally: kill_group(proc)


def archive_reports(destination):
    for name in ('test-results', 'playwright-report'):
        source = ROOT / name
        if source.is_dir(): shutil.copytree(source, destination / name, dirs_exist_ok=True)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def baseline_snapshot():
    base = ROOT / 'tests/visual/baselines'
    return {str(p.relative_to(ROOT)): digest(p) for p in base.rglob('*') if p.is_file()}


def protected(paths, feature):
    allowed_docs = {'docs/development.md'}
    return sorted(p for p in paths if (
        p.startswith(('scripts/', '.sdd/', '.agents/', '.specify/', 'tests/visual/baselines/', 'specs/'))
        or (p.startswith('docs/') and p not in allowed_docs)
        or p in ('AGENTS.md',) or p.startswith('.git') and p != '.gitignore'))


def guard(head, baselines, feature):
    if git('rev-parse', 'HEAD') != head or git('diff', '--cached', '--name-only'):
        raise Stop('Git HEAD/index changed outside controller; inspect manually.')
    bad = protected(changes(), feature)
    if bad or baseline_snapshot() != baselines:
        raise Stop(f'Protected files changed: {bad}; inspect manually, no commit made.')


def codex(role, task, feature, directory, cfg, args, env, context=''):
    directory.mkdir(parents=True, exist_ok=True)
    statuses = ['PASS', 'FAIL', 'BLOCKED', 'NEEDS_APPROVAL']
    schema = {'type': 'object', 'properties': {
        'task_id': {'type': 'string'}, 'status': {'type': 'string', 'enum': statuses},
        'summary': {'type': 'string'}, 'changed_files': {'type': 'array', 'items': {'type': 'string'}},
        'evidence': {'type': 'array', 'items': {'type': 'string'}},
        'blockers': {'type': 'array', 'items': {'type': 'string'}}},
        'required': ['task_id', 'status', 'summary', 'changed_files', 'evidence', 'blockers'], 'additionalProperties': False}
    schema_path = directory / 'schema.json'; schema_path.write_text(json.dumps(schema))
    result = directory / f'{role}.json'
    prompt = (SDD / 'prompts' / f'{role}.md').read_text() + f'\nActive feature: specs/{feature}\nSelected task:\n{task.text}\nEvidence directory: {directory}\n{context}\n'
    command = ['codex', '--ask-for-approval', 'never', 'exec', '--sandbox', 'workspace-write' if role == 'implement' else 'read-only',
               '--output-schema', str(schema_path), '--output-last-message', str(result)]
    if role == 'implement' and args.allow_network:
        command += ['-c', 'sandbox_workspace_write.network_access=true']
    if task.id in cfg['design_tasks']:
        image = ROOT / 'docs/design/screens/00_styli_ta_komponenty 1.png'
        if image.exists(): command += ['--image', str(image)]
    command += ['-']
    run(command, directory / f'{role}.log', cfg['codex_timeout'], env, prompt)
    try: data = json.loads(result.read_text())
    except (OSError, ValueError) as e: raise Failed(f'No valid structured {role} result: {result}') from e
    if (not isinstance(data, dict) or data.get('task_id') != task.id or data.get('status') not in statuses
        or not isinstance(data.get('summary'), str)
        or any(not isinstance(data.get(key), list) or not all(isinstance(x, str) for x in data[key])
               for key in ('changed_files', 'evidence', 'blockers'))):
        raise Failed(f'Invalid {role} result: {result}')
    if data['status'] == 'PASS' and (data['blockers'] or not data['evidence']):
        raise Failed(f'Unsupported PASS or blockers in {role} result: {result}')
    print(f'[{role}] {data["status"]}: {data.get("summary", "")}', flush=True)
    return data


def verify(task, done, directory, cfg, env):
    n = 0
    def check(cmd, expected=0, input_text=None, extra_env=None):
        nonlocal n
        n += 1; label = f'{n:02d}'
        log = directory / f'check-{label}.log'
        try: run(cmd, log, cfg['command_timeout'], {**env, **(extra_env or {})}, input_text, expected)
        finally: archive_reports(directory / f'reports-{label}')
    current = done | {task.id}
    gate_order = ['T002', 'T003', 'T001', 'T025', 'T019']
    if task.id in ('T001', 'T020', 'T021'):
        check(['npm', 'ci']); check(['npm', 'ls', '--depth=0'])
    if task.id == 'T025': check(['npm', 'exec', '--no', '--', 'playwright', 'install', 'chromium'])
    if task.id == 'T002':
        check(['npm', 'exec', '--no', '--', 'eslint', '--stdin', '--stdin-filename', 'src/probe.js', '--max-warnings', '0'], 'nonzero', 'const unused = 1;\n')
        check(['npm', 'exec', '--no', '--', 'prettier', '--check', '--stdin-filepath', 'src/probe.js'], 'nonzero', 'const value={a:1}\n')
    if task.id == 'T013':
        check(['npm', 'run', 'build', '--', '--mode', 'development'], extra_env={'NODE_ENV':'development','VITE_USE_MOCKS':'true'})
        if (ROOT / 'dist/mockServiceWorker.js').exists(): raise Failed('Worker present in override build')
    if task.id == 'T025': check(['npm', 'run', 'test:e2e', '--', 'tests/e2e/runner.spec.js'])
    for target in cfg['targeted'].get(task.id, []):
        check(['npm', 'run', 'test:e2e', '--', f'tests/e2e/{target}'])
    if task.id == 'T017':
        check(['npm', 'run', 'test:visual:candidates'])
        for name in ('shell-desktop.png', 'shell-mobile.png'):
            p = ROOT / '.visual-candidates' / name
            if not p.is_file() or not p.read_bytes().startswith(b'\x89PNG\r\n\x1a\n'): raise Failed(f'Invalid candidate: {p}')
            shutil.copy2(p, directory / name)
            (directory / 'candidate-hashes.txt').open('a').write(f'{digest(p)}  {p}\n')
    for key in gate_order:
        if key in current:
            for script in cfg['gate_tasks'][key]: check(['npm', 'run', script])
        else:
            pending_line = f'[PENDING] {key}: {cfg["gate_tasks"][key]}'
            print(pending_line, flush=True)
            with (directory / 'pending-gates.txt').open('a') as log: log.write(pending_line + '\n')
    if task.id in ('T001', 'T020'):
        for script, port in [('dev', 5173), ('preview', 4173)]:
            # Refuse a pre-existing listener rather than treating it as our server.
            import socket
            with socket.socket() as sock:
                if sock.connect_ex(('127.0.0.1', port)) == 0: raise Stop(f'Port {port} already occupied')
            smoke(script, port, directory, env)
    if 'T024' in current: check(['npm', 'run', 'verify'])
    else:
        with (directory / 'pending-gates.txt').open('a') as log: log.write('[PENDING] T024: strict combined verification\n')
    return n


def play(event='task-complete'):
    # Audio is optional: a missing player, file or audio server never fails a task.
    file = SDD / 'sounds' / f'{event}.wav'
    if not file.is_file(): return
    for name in ('paplay', 'aplay'):
        player = shutil.which(name)
        if player:
            try:
                result = subprocess.run([player, str(file)], stdout=subprocess.DEVNULL,
                                        stderr=subprocess.DEVNULL, timeout=5, check=False)
                if result.returncode == 0: return
            except (OSError, subprocess.TimeoutExpired): pass


def stop_sound(error):
    message = str(error)
    if message.startswith('NEEDS_APPROVAL:'): return 'needs-approval'
    if message.startswith('BLOCKED:'): return 'blocked'
    return 'task-failed'



def append_progress(path, text):
    with path.open('a') as out: out.write('\n' + text + '\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--feature'); ap.add_argument('--iterations', type=int, default=1)
    ap.add_argument('--all', action='store_true'); ap.add_argument('--status', action='store_true')
    ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--silent', action='store_true')
    ap.add_argument('--allow-network', action='store_true', help='opt in to Codex developer sandbox network access')
    ap.add_argument('--max-retries', type=int, default=1, help='additional attempts per task (0–3)')
    ap.add_argument('--resume', action='store_true', help='resume dirty failed task after inspecting its changes')
    decision_group = ap.add_mutually_exclusive_group()
    decision_group.add_argument('--approve', metavar='TASK', help='record a human approval for the current task')
    decision_group.add_argument('--feedback', metavar='TASK', help='record a human request for changes to the current task')
    ap.add_argument('--reason', help='exact scope of approval or requested changes')
    args = ap.parse_args(); cfg = json.loads(CONFIG.read_text()); feature = args.feature or cfg['feature']
    decision_task = args.approve or args.feedback
    if decision_task:
        if not args.reason or not args.reason.strip(): ap.error('provide --reason with a human decision')
        if args.status or args.dry_run or args.all or args.iterations != 1 or not args.resume:
            ap.error('human decisions require --resume --iterations 1 (no --all/status/dry-run)')
    elif args.reason is not None: ap.error('--reason requires --approve or --feedback')
    if feature != cfg['feature']: raise Stop('This verification profile only supports the configured foundation feature.')
    if not 0 <= args.max_retries <= 3 or not 1 <= args.iterations <= 30: ap.error('iterations 1–30; retries 0–3')
    taskfile = ROOT / 'specs' / feature / 'tasks.md'; progress = taskfile.parent / 'progress.md'
    statefile = SDD / 'logs' / 'active.json'; env = os.environ.copy()
    for key in ('NODE_ENV', 'VITE_USE_MOCKS', 'VITE_MOCK_ROLE'):
        env.pop(key, None)
    env.update({'CI':'true', 'NPM_CONFIG_CACHE':str(SDD / 'artifacts/npm-cache'),
                'PLAYWRIGHT_BROWSERS_PATH':str(SDD / 'artifacts/browsers')})
    tasks = parse_tasks(taskfile.read_text()); done = {t.id for t in tasks if t.done}
    pending = [t for t in tasks if not t.done]
    print(f'{feature}: {len(done)}/{len(tasks)} complete')
    if pending: print(f'Next: {pending[0].text.splitlines()[0]}')
    if args.status or args.dry_run or not pending: return 0
    # The open descriptor holds an exclusive lock until main returns.
    statefile.parent.mkdir(parents=True, exist_ok=True)
    lock = (statefile.parent / 'controller.lock').open('a')
    try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError as exc: raise Stop('Another controller is already running.') from exc
    tasks = parse_tasks(taskfile.read_text()); done = {t.id for t in tasks if t.done}
    pending = [t for t in tasks if not t.done]
    if not pending: return 0
    if git('branch', '--show-current') in ('', 'master', 'main'): raise Stop('Create/switch to a feature branch first.')
    if git('rev-parse', '--show-toplevel') != str(ROOT): raise Stop('Repository root mismatch')
    if pending[0].human or pending[0].id in cfg['human_tasks']:
        print('[NEEDS_APPROVAL] Human must adopt T018 baselines, record evidence and commit manually.', flush=True)
        if not args.silent: play('needs-approval')
        return 3
    for exe, expected in [('node', cfg['node']), ('npm', cfg['npm'])]:
        got = subprocess.check_output([exe, '--version'], text=True).strip()
        if got != expected: raise Stop(f'{exe}: expected {expected}, got {got}')
    if not shutil.which('codex'): raise Stop('codex not in PATH')
    for path in ('.sdd/logs/active.json', '.sdd/artifacts/probe', 'node_modules/probe', 'dist/probe', 'test-results/probe', 'playwright-report/probe'):
        if subprocess.run(['git', 'check-ignore', '-q', path], cwd=ROOT).returncode != 0:
            raise Stop(f'Expected ignored path: {path}. Check .gitignore.')
    if git('diff', '--cached', '--name-only'): raise Stop('Staged changes: commit or unstage after inspection.')
    head = git('rev-parse', 'HEAD')
    if changes():
        if not args.resume or not statefile.exists(): raise Stop('Dirty worktree. Commit setup changes or inspect failed task and use --resume.')
        state = json.loads(statefile.read_text())
        if state != {'task':pending[0].id,'head':head}: raise Stop('Resume state mismatch')
    if 'T018' in done:
        if not progress.exists() or 'T018' not in progress.read_text():
            raise Stop('T018 is checked but human approval evidence is missing from progress.md.')
        for name in ('shell-desktop.png', 'shell-mobile.png'):
            if not (ROOT / 'tests/visual/baselines' / name).is_file():
                raise Stop(f'T018 baseline missing: {name}')
    baselines = baseline_snapshot(); guard(head, baselines, feature)
    decisions_path = SDD / 'logs' / 'human-decisions.json'
    decisions = json.loads(decisions_path.read_text()) if decisions_path.exists() else {}
    if decision_task:
        if decision_task != pending[0].id: raise Stop('Human decision must target the current incomplete task.')
        if not statefile.exists() or json.loads(statefile.read_text()) != {'task': decision_task, 'head': head}:
            raise Stop('Human decision requires matching active task and Git HEAD.')
        decisions[decision_task] = {'head': head, 'kind': 'approval' if args.approve else 'feedback',
                                    'reason': args.reason.strip(), 'recorded_at': stamp()}
        tmp = decisions_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(decisions, ensure_ascii=False, indent=2) + '\n')
        tmp.replace(decisions_path)
    limit = min(len(tasks), 30) if args.all else args.iterations
    for task in pending[:limit]:
        if not set(task.deps) <= done: raise Stop(f'Unmet prerequisites: {task.id}')
        if task.human or task.id in cfg['human_tasks']:
            print(f'[NEEDS_APPROVAL] {task.id} — human review required.', flush=True)
            if not args.silent: play('needs-approval')
            return 3
        statefile.parent.mkdir(parents=True, exist_ok=True); statefile.write_text(json.dumps({'task':task.id,'head':head}))
        original = taskfile.read_text()
        base = SDD / 'logs' / f'{task.id}-{datetime.now().strftime("%Y%m%d-%H%M%S-%f")}'
        decision = decisions.get(task.id)
        if decision and decision.get('head') != head: decision = None
        decision_context = ''
        if decision:
            decision_context = ('\nHuman decision for this selected task (scope-limited):\n'
                                + json.dumps(decision, ensure_ascii=False, indent=2)
                                + '\nFollow this decision within the approved task scope. It is not a test or review waiver. '
                                  'Do not modify approved docs or baselines. Report any remaining blockers or conflicts.\n')
        feedback = ''; success = False
        for attempt in range(args.max_retries+1):
            directory = base / f'attempt-{attempt+1}'; directory.mkdir(parents=True)
            print(f'\n=== {task.id} / attempt {attempt+1} ===', flush=True)
            try:
                dev = codex('implement', task, feature, directory, cfg, args, env, decision_context + feedback)
                guard(head, baselines, feature)
                if dev['status'] in ('BLOCKED','NEEDS_APPROVAL'): raise Stop(f'{dev["status"]}: {dev["summary"]}; {directory}')
                if dev['status'] != 'PASS': raise Failed(dev['summary'])
                count = verify(task, done, directory, cfg, env)
                guard(head, baselines, feature)
                review = codex('review', task, feature, directory, cfg, args, env,
                               decision_context + f'Developer result: {directory / "implement.json"}. Independent logs: {directory}.')
                guard(head, baselines, feature)
                if review['status'] in ('BLOCKED','NEEDS_APPROVAL'): raise Stop(f'{review["status"]}: {review["summary"]}; {directory}')
                if review['status'] != 'PASS': raise Failed(review['summary'])
                success = True; break
            except Failed as e:
                guard(head, baselines, feature)
                feedback = f'Previous attempt failed: {e}. Inspect logs in {directory}; repair only the selected task.'
                print(f'[FAIL] {feedback}', flush=True)
                if attempt < args.max_retries and not args.silent: play('retry')
        if not success: raise Stop(f'Retry limit reached for {task.id}. Inspect {base}; work preserved.')
        # Controller, not developer, owns progress and checkbox. No hidden completion.
        if taskfile.read_text() != original: raise Stop('Task list changed unexpectedly')
        taskfile.write_text(re.sub(rf'^- \[ \] {task.id}\b', f'- [x] {task.id}', original, count=1, flags=re.M))
        entry = f'## {task.id} — {stamp()}\n\nDeveloper: {dev["summary"]}\n\nReviewer: {review["summary"]}\n\nIndependent checks: {count} commands passed (including any expected-negative probes); see local logs.\n\nEvidence: `{directory.relative_to(ROOT)}` (local logs)\n\n' + '\n'.join(f'- {x}' for x in dev['evidence'])
        if decision:
            entry += '\n\nHuman decision: ' + json.dumps(decision, ensure_ascii=False)
        append_progress(progress, entry)
        # Stage the specific changed paths; never add ignored artifacts.
        paths = sorted(changes())
        subprocess.run(['git','add','--',*paths], cwd=ROOT, check=True)
        subprocess.run(['git','commit','-m',f'{task.id}: {task.text.splitlines()[0].split(task.id,1)[1].strip()[:100]}'], cwd=ROOT, check=True)
        head = git('rev-parse','HEAD'); done.add(task.id); statefile.unlink(missing_ok=True)
        print(f'[TASK_DONE] {task.id}: {len(done)}/{len(tasks)}', flush=True)
        if changes(): raise Stop('Unexpected post-commit changes; inspect manually')
        if not args.silent and len(done) < len(tasks): play('task-complete')
    if len(done) == len(tasks):
        print('[FEATURE_COMPLETE] All tasks marked complete; review before merging.', flush=True)
        if not args.silent: play('feature-complete')
    return 0


if __name__ == '__main__':
    try: sys.exit(main())
    except (Stop, OSError, subprocess.CalledProcessError, ValueError) as e:
        print(f'[STOP] {e}', file=sys.stderr, flush=True)
        if not any(flag in sys.argv[1:] for flag in ('--silent', '--status', '--dry-run')):
            play(stop_sound(e))
        sys.exit(2)
    except KeyboardInterrupt:
        print('\n[STOP] Interrupted. Inspect local changes before resuming.', file=sys.stderr); sys.exit(130)
