"""Feature-scoped human checkpoints and manual baseline adoption evidence."""
import re
import subprocess
from datetime import datetime

from ralph_config import FOUNDATION, safe_path
from ralph_verify import matches
from ralph_state import Stop, digest, load_state, write_state


def record(path, state, kind, reason, stamp):
    decisions = load_state(path) or {}
    task = state['identity']['task']
    scope = state.get('checkpoint')
    if not scope:
        if kind != 'feedback' or state.get('outcome') != 'BLOCKED' or state.get('phase') != 'implement':
            raise Stop('Human decision requires a checkpoint or blocked implementation.')
        scope = {'mode': 'blocked-implementation', 'id': state['run'], 'attempt': state['attempt']}
    decision = {'identity': state['identity'], 'scope': scope,
                'kind': kind, 'reason': reason.strip(), 'recorded_at': stamp(),
                'status': 'accepted' if kind == 'approval' else 'changes-requested'}
    history = decisions.setdefault('history', [])
    history.append(decision)
    write_state(path, decisions)
    return decision


def foundation_approval(root, feature, tasks):
    if feature != FOUNDATION or not any(task.id == 'T018' and task.done for task in tasks):
        return None
    name = f'specs/{FOUNDATION}/progress.md'
    path = safe_path(root, name)
    if not path.is_file():
        return None
    section = re.search(r'^## T018\b[^\n]*\n(.*?)(?=^## |\Z)', path.read_text(), re.M | re.S)
    if not section or not re.search(r'^- Status: APPROVED$', section[1], re.M):
        return None
    date = re.search(r'^- Date: (\S+)$', section[1], re.M)
    if not date:
        return None
    try:
        # Python 3.10 accepts offsets but requires a numeric offset for UTC.
        parsed = datetime.fromisoformat(date[1].replace('Z', '+00:00'))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return f'T018 approval {date[1]} {feature} historical/manual_baseline approved ({name})'


def report(path, historical=None):
    entries = load_state(path) or {}
    history = entries.get('history', [])
    for key, value in entries.items():
        if key != 'history':
            history.append({**value, 'scope': {'mode': 'legacy', 'id': value.get('stop', '')},
                            'status': 'historical'})
    if historical:
        print(historical)
    if not history and not historical:
        print('No recorded human decisions.')
    for decision in history:
        identity = decision['identity']
        scope = decision['scope']
        print(f'{identity["task"]} {decision["kind"]} {decision["recorded_at"]} '
              f'{identity["feature"]} {scope["mode"]}/{scope["id"]} {decision["status"]} '
              f'{identity["branch"]}@{identity["head"][:12]}')


def candidates(checkout, checkpoint):
    result = {}
    for baseline, name in checkpoint['candidates'].items():
        if subprocess.run(['git', 'check-ignore', '-q', '--', name], cwd=checkout.root).returncode:
            raise Stop(f'Candidate must be ignored by Git: {name}')
        candidate = safe_path(checkout.root, name, file=True)
        data = candidate.read_bytes()
        if not data.startswith(b'\x89PNG\r\n\x1a\n'):
            raise Stop(f'Invalid candidate PNG: {name}')
        result[baseline] = [False, digest(data)]
    return result


def verify_manual_commit(checkout, state, taskfile, progress, roots_snapshot, policy, checkpoint):
    if (candidates(checkout, checkpoint) != state['checkpoint']['candidate_hashes']
            or not matches(checkout.root, state['checkpoint'].get('artifacts', {}))):
        raise Stop('Checkpoint candidate hashes changed before manual commit validation.')
    identity = state['identity']
    old_head = identity['head']
    current = checkout.head()
    checkout.assert_unstaged(current)
    if (identity != checkout.identity(identity['feature'], identity['task'], old_head, identity['revision'])
            or state['policy'] != policy or current == old_head
            or checkout.git('show', '-s', '--format=%P', current) != old_head
            or checkout.snapshot(current) or roots_snapshot != state['baselines']):
        raise Stop('Manual baseline commit does not match the reviewed checkpoint checkout.')
    task_name = taskfile.relative_to(checkout.root).as_posix()
    progress_name = progress.relative_to(checkout.root).as_posix()
    expected = state['snapshot']
    paths = set(checkout.git('diff', '--no-renames', '--name-only', '-z', old_head, current).split('\0')) - {''}
    if paths != expected.keys() | {task_name, progress_name}:
        raise Stop('Manual baseline commit differs from the reviewed paths or hashes.')
    for name, value in expected.items():
        entry = checkout.git('ls-tree', current, '--', name)
        if value is None and not entry:
            continue
        mode = '100755' if value and value[0] else '100644'
        if (not value or not entry.startswith(f'{mode} blob ')
                or digest(checkout.git('show', f'{current}:{name}', binary=True)) != value[1]):
            raise Stop(f'Manual baseline commit differs from reviewed bytes: {name}')
    for name in (task_name, progress_name):
        prior_entry = checkout.git('ls-tree', old_head, '--', name)
        mode = prior_entry.split(' ', 1)[0] if prior_entry else '100644'
        entry = checkout.git('ls-tree', current, '--', name)
        if (mode not in ('100644', '100755') or not entry.startswith(f'{mode} blob ')
                or checkout.git('show', f'{current}:{name}', binary=True) != (checkout.root / name).read_bytes()):
            raise Stop(f'Manual baseline bookkeeping differs from reviewed mode or committed bytes: {name}')
    task = identity['task']
    prior_tasks = checkout.git('show', f'{old_head}:{task_name}', binary=True).decode()
    expected_tasks = re.sub(rf'^- \[ \] {task}\b', f'- [x] {task}', prior_tasks, count=1, flags=re.M)
    if taskfile.read_bytes() != expected_tasks.encode():
        raise Stop('Manual baseline commit must check only the reviewed task.')
    prior_progress = state['progress']
    content = progress.read_text()
    if not content.startswith(prior_progress):
        raise Stop('Manual baseline commit changed prior progress evidence.')
    entry = content[len(prior_progress):]
    headers = re.findall(r'^## (T\d{3})\b', entry, re.M)
    if headers != [task] or any(marker not in entry for marker in checkpoint['approval_evidence']):
        raise Stop('Manual baseline commit is missing required progress evidence.')
    if any(value[1] not in entry for value in state['checkpoint']['candidate_hashes'].values()):
        raise Stop('Record each approved candidate SHA-256 in the new progress entry.')
    checkout.assert_unstaged(current)
    if checkout.snapshot(current):
        raise Stop('Manual baseline checkout changed during commit validation.')
    return current
