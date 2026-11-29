#!/usr/bin/env python3
"""Bounded, single-task Codex loop for zapasOk feature specifications (Linux, Python 3.10+)."""
import argparse
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

sys.dont_write_bytecode = True

import ralph_config
import ralph_verify
from ralph_state import Checkout, Stop, load_state, write_state

ROOT = Path(__file__).resolve().parent.parent
SDD = ROOT / '.sdd'
LINE = re.compile(r'^- \[([ xX])\] (T\d{3})\b[^\n]*', re.M)
ID = re.compile(r'\bT\d{3}\b')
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
    if log.is_symlink():
        raise Stop(f'Unexpected symlink: {log}')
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
    if rc != expected: raise Failed(f'Exit {rc}, expected {expected}: {cmd}; see {log}')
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


def baseline_snapshot(checkout, roots):
    result = {}
    for relative in roots:
        base = ralph_config.safe_path(ROOT, relative)
        if base.exists() and not base.is_dir():
            raise Stop(f'Invalid baseline directory: {relative}')
        for path in base.rglob('*'):
            if path.is_symlink() or not path.is_dir():
                name = path.relative_to(ROOT).as_posix()
                result[name] = checkout.file_state(name)
    return result


def protected(paths, feature):
    allowed_docs = {'docs/development.md'}
    return sorted(p for p in paths if (
        p.startswith(('scripts/', '.sdd/', '.agents/', '.specify/', 'tests/visual/baselines/', 'specs/'))
        or (p.startswith('docs/') and p not in allowed_docs)
        or p in ('AGENTS.md',) or p.startswith('.git') and p != '.gitignore'))


def guard(checkout, head, baselines, roots, feature):
    checkout.assert_unstaged(head)
    snapshot = checkout.snapshot(head)
    bad = protected(snapshot, feature)
    if bad or baseline_snapshot(checkout, roots) != baselines:
        raise Stop(f'Protected files or baselines changed: {bad}; inspect manually.')
    return snapshot


def codex(role, task, feature, directory, timeout, args, env, images, context=''):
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
    for image in images:
        command += ['--image', str(ralph_config.image_path(ROOT, image))]
    command += ['-']
    run(command, directory / f'{role}.log', timeout, env, prompt)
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



def doctor(cfg, legacy):
    print(f'Configuration: {"v1 compatibility" if legacy else "v2"}')
    print(f'Python: {sys.version.split()[0]} (requires 3.10+)')
    missing = []
    for name in ('git', 'node', 'npm', 'codex'):
        executable = shutil.which(name)
        expected = cfg['toolchain'].get(name)
        version_note = f' (configured version {expected}, unchecked)' if expected else ''
        print(f'{name}: {executable or "missing"}{version_note}')
        if not executable:
            missing.append(name)
    if 'git' not in missing:
        print(f'Git branch: {git("branch", "--show-current") or "(detached)"}')
        print(f'Git root: {git("rev-parse", "--show-toplevel")}')
    print('Codex credentials and tool versions are checked separately during execution or setup.')
    return 2 if missing else 0


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--version', action='version', version=f'Ralph Loop {ralph_config.VERSION}')
    ap.add_argument('--feature'); ap.add_argument('--iterations', type=int)
    inspection = ap.add_mutually_exclusive_group()
    inspection.add_argument('--features', action='store_true', help='list configured features')
    inspection.add_argument('--doctor', action='store_true', help='report local environment readiness')
    inspection.add_argument('--status', action='store_true')
    inspection.add_argument('--dry-run', action='store_true')
    ap.add_argument('--all', action='store_true'); ap.add_argument('--silent', action='store_true')
    ap.add_argument('--allow-network', action='store_true', help='opt in to Codex developer sandbox network access')
    ap.add_argument('--max-retries', type=int, help='additional attempts per task (0–3)')
    ap.add_argument('--resume', action='store_true', help='resume dirty failed task after inspecting its changes')
    decision_group = ap.add_mutually_exclusive_group()
    decision_group.add_argument('--approve', metavar='TASK', help='record a human approval for the current task')
    decision_group.add_argument('--feedback', metavar='TASK', help='record a human request for changes to the current task')
    ap.add_argument('--reason', help='exact scope of approval or requested changes')
    args = ap.parse_args()
    global_cfg, entries, queues, owners, legacy = ralph_config.load(ROOT, parse_tasks)
    execution = global_cfg['execution']
    args.iterations = execution.get('default_iterations', 1) if args.iterations is None else args.iterations
    args.max_retries = execution.get('default_max_retries', 1) if args.max_retries is None else args.max_retries
    max_iterations = execution.get('max_iterations', 30)
    read_only = args.status or args.dry_run or args.features or args.doctor
    decision_task = args.approve or args.feedback
    if decision_task:
        if not args.reason or not args.reason.strip(): ap.error('provide --reason with a human decision')
        if read_only or args.all or args.iterations != 1 or not args.resume:
            ap.error('human decisions require --resume --iterations 1 (no --all/status/dry-run)')
    elif args.reason is not None: ap.error('--reason requires --approve or --feedback')
    if not 0 <= args.max_retries <= 3 or not 1 <= args.iterations <= max_iterations:
        ap.error(f'iterations 1–{max_iterations}; retries 0–3')
    if args.features or args.doctor:
        if args.feature is not None and args.feature not in entries:
            raise Stop(f'Unknown feature: {args.feature}')
        for slug in ([args.feature] if args.feature else sorted(entries)):
            tasks = queues[slug]
            print(f'{slug}: {sum(task.done for task in tasks)}/{len(tasks)} complete')
        if not entries:
            print('No configured features.')
        if args.doctor:
            return doctor(global_cfg, legacy is not None)
        return 0
    branch = '' if args.feature else git('branch', '--show-current')
    feature = ralph_config.select(entries, queues, owners, args.feature, branch, read_only or legacy is not None or args.resume)
    tasks = queues[feature]
    print(f'{feature}: {sum(task.done for task in tasks)}/{len(tasks)} complete')
    pending = [task for task in tasks if not task.done]
    if pending:
        print(f'Next: {pending[0].text.splitlines()[0]}')
    if read_only:
        return 0
    feature_dir = f'specs/{feature}'
    ralph_config.safe_path(ROOT, f'.sdd/logs/{feature}')
    metadata = ralph_config.safe_path(Path(git('rev-parse', '--absolute-git-dir')), f'ralph/{feature}')
    if not pending and not (metadata / 'finalization.json').exists():
        if args.approve or args.feedback:
            raise Stop('No incomplete task can accept a human decision.')
        return 0
    if any(key in os.environ for key in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR',
                                         'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
                                         'GIT_NAMESPACE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS')):
        raise Stop('Clear Git repository/index override variables before execution.')
    checkout = Checkout(ROOT)
    with checkout.lock():
        current = ralph_config.load(ROOT, parse_tasks)
        selected = ralph_config.select(current[1], current[2], current[3], args.feature,
                                       checkout.branch.removeprefix('refs/heads/'), legacy is not None or args.resume)
        if selected != feature or current != (global_cfg, entries, queues, owners, legacy):
            raise Stop('Feature selection or configuration changed during preflight.')
        if metadata != ralph_config.safe_path(Path(checkout.git_dir), f'ralph/{feature}'):
            raise Stop('Git worktree metadata changed during preflight.')
        return execute(args, checkout, feature, feature_dir, metadata, global_cfg, entries[feature], tasks)


def execute(args, checkout, feature, feature_dir, metadata, global_cfg, profile, tasks):
    taskfile = ROOT / feature_dir / 'tasks.md'
    progress = taskfile.parent / 'progress.md'
    statefile = metadata / 'active.json'
    journal_path = metadata / 'finalization.json'
    decisions_path = metadata / 'human-decisions.json'
    done = {task.id for task in tasks if task.done}
    pending = [task for task in tasks if not task.done]
    for path in (f'.sdd/logs/{feature}/runs/probe', '.sdd/artifacts/probe', 'node_modules/probe',
                 'dist/probe', 'test-results/probe', 'playwright-report/probe'):
        ralph_config.safe_path(ROOT, path)
        if subprocess.run(['git', 'check-ignore', '-q', path], cwd=ROOT).returncode != 0:
            raise Stop(f'Expected ignored path: {path}. Check .gitignore.')
    roots = global_cfg['verification']['baseline_roots']
    journal = load_state(journal_path)
    if journal is not None:
        if not args.resume or args.approve or args.feedback:
            raise Stop('Finalization pending; inspect Git and the journal, then use --resume.')
        if journal['identity']['feature'] != feature:
            raise Stop('Finalization journal feature mismatch.')
        if baseline_snapshot(checkout, roots) != journal['baselines']:
            raise Stop('Approved baseline state changed since finalization was prepared.')
        commit = checkout.finish(journal)
        statefile.unlink(missing_ok=True)
        journal_path.unlink()
        print(f'[TASK_DONE] Recovered local commit {commit}')
        return 0
    if not pending:
        return 0
    head = checkout.head()
    baselines = baseline_snapshot(checkout, roots)
    snapshot = guard(checkout, head, baselines, roots, feature)
    if snapshot and (SDD / 'logs' / 'active.json').exists() and not statefile.exists():
        raise Stop('Legacy dirty execution state requires reconciliation with the v1 controller.')
    decisions = load_state(decisions_path) or {}
    state = load_state(statefile)
    policy = json.dumps([global_cfg, profile], sort_keys=True)

    def identity_for(task):
        revision = hashlib.sha256((policy + '\0' + taskfile.read_text()).encode()).hexdigest()
        return checkout.identity(feature, task.id, head, revision)

    identity = identity_for(pending[0])
    if args.resume and not state:
        raise Stop('No resumable execution state for the selected feature.')
    if state or snapshot:
        if not args.resume or not state:
            raise Stop('Dirty worktree or active state. Inspect the run and use --resume where applicable.')
        if state.get('identity') != identity or state.get('snapshot') != snapshot:
            raise Stop('Resume state mismatch: checkout, task, policy or working files changed.')
    decision_task = args.approve or args.feedback
    if decision_task:
        if decision_task != pending[0].id or not state or not args.resume:
            raise Stop('Human decision requires matching active task and checkout.')
        decisions[decision_task] = {'identity': identity, 'stop': state['run'], 'snapshot': snapshot,
                                    'kind': 'approval' if args.approve else 'feedback',
                                    'reason': args.reason.strip(), 'recorded_at': stamp()}
        write_state(decisions_path, decisions)

    checkpoints = profile.get('checkpoints', {})
    for task_id, checkpoint in checkpoints.items():
        if task_id in done and checkpoint['mode'] == 'manual_baseline':
            if not progress.is_file() or not re.search(rf'^## {task_id}\b', progress.read_text(), re.M):
                raise Stop(f'{task_id} is checked but human approval evidence is missing from progress.md.')
            for name in checkpoint['baseline_paths']:
                ralph_config.safe_path(ROOT, name, file=True)
    if pending[0].id in checkpoints:
        print(f'[NEEDS_APPROVAL] {pending[0].id} — {checkpoints[pending[0].id]["instruction"]}', flush=True)
        if not args.silent:
            play('needs-approval')
        return 3
    for exe, expected in global_cfg['toolchain'].items():
        got = subprocess.check_output([exe, '--version'], text=True).strip()
        if got != expected:
            raise Stop(f'{exe}: expected {expected}, got {got}')
    if not shutil.which('codex'):
        raise Stop('codex not in PATH')
    env = os.environ.copy()
    for key in ('NODE_ENV', 'VITE_USE_MOCKS', 'VITE_MOCK_ROLE'):
        env.pop(key, None)
    env.update({'CI': 'true', 'NPM_CONFIG_CACHE': str(SDD / 'artifacts/npm-cache'),
                'PLAYWRIGHT_BROWSERS_PATH': str(SDD / 'artifacts/browsers')})
    metadata.mkdir(parents=True, exist_ok=True)
    limit = min(len(tasks), global_cfg['execution'].get('max_iterations', 30)) if args.all else args.iterations
    for task in pending[:limit]:
        if not set(task.deps) <= done: raise Stop(f'Unmet prerequisites: {task.id}')
        if task.id in checkpoints:
            print(f'[NEEDS_APPROVAL] {task.id} — {checkpoints[task.id]["instruction"]}', flush=True)
            if not args.silent:
                play('needs-approval')
            return 3
        identity = identity_for(task)
        images = ralph_config.task_images(profile, task.id)
        timeout = global_cfg['execution']['codex_timeout_seconds']
        run_id = uuid.uuid4().hex
        active = {'identity': identity, 'run': run_id, 'snapshot': None}
        write_state(statefile, active)
        original = taskfile.read_text()
        base = ralph_config.safe_path(ROOT, f'.sdd/logs/{feature}/runs/{run_id}/{task.id}')
        decision = decisions.get(task.id)
        if (decision and (not state or decision['identity'] != identity or decision['stop'] != state['run']
                          or decision['snapshot'] != state['snapshot'])):
            decision = None
        decision_context = ''
        if decision:
            decision_context = ('\nHuman decision for this selected task (scope-limited):\n'
                                + json.dumps(decision, ensure_ascii=False, indent=2)
                                + '\nFollow this decision within the approved task scope. It is not a test or review waiver. '
                                  'Do not modify approved docs or baselines. Report any remaining blockers or conflicts.\n')
        feedback = ''; success = False
        for attempt in range(args.max_retries+1):
            directory = base / f'attempt-{attempt+1}'; directory.mkdir(parents=True)
            active.update(attempt=attempt + 1, phase='implement')
            write_state(statefile, active)
            print(f'\n=== {task.id} / attempt {attempt+1} ===', flush=True)
            try:
                dev = codex('implement', task, feature, directory, timeout, args, env, images, decision_context + feedback)
                ralph_config.safe_path(ROOT, directory.relative_to(ROOT).as_posix())
                observed = guard(checkout, head, baselines, roots, feature)
                if dev['status'] in ('BLOCKED', 'NEEDS_APPROVAL'):
                    write_state(statefile, {**active, 'snapshot': observed})
                    raise Stop(f'{dev["status"]}: {dev["summary"]}; {directory}')
                if dev['status'] != 'PASS': raise Failed(dev['summary'])
                implemented = observed
                active['phase'] = 'verify'
                write_state(statefile, active)
                try:
                    count = ralph_verify.verify(ROOT, task.id, done, directory, global_cfg, profile,
                                                env, run, smoke, archive_reports, Failed)
                except Failed:
                    raise
                except (Stop, OSError, ValueError):
                    if guard(checkout, head, baselines, roots, feature) == implemented:
                        write_state(statefile, {**active, 'snapshot': implemented})
                    raise
                reviewed = guard(checkout, head, baselines, roots, feature)
                if reviewed != implemented:
                    raise Stop('Worktree changed during independent verification.')
                active['phase'] = 'review'
                write_state(statefile, active)
                review = codex('review', task, feature, directory, timeout, args, env, images,
                               decision_context + f'Developer result: {directory / "implement.json"}. Independent logs: {directory}.')
                observed = guard(checkout, head, baselines, roots, feature)
                if observed != reviewed:
                    raise Stop('Worktree changed during review.')
                if review['status'] in ('BLOCKED', 'NEEDS_APPROVAL'):
                    write_state(statefile, {**active, 'snapshot': observed})
                    raise Stop(f'{review["status"]}: {review["summary"]}; {directory}')
                if review['status'] != 'PASS': raise Failed(review['summary'])
                success = True; break
            except Failed as e:
                observed = guard(checkout, head, baselines, roots, feature)
                if active['phase'] == 'verify' and observed != implemented:
                    raise Stop('Worktree changed during independent verification.') from e
                if active['phase'] == 'review' and observed != reviewed:
                    raise Stop('Worktree changed during review.') from e
                write_state(statefile, {**active, 'snapshot': observed})
                feedback = f'Previous attempt failed: {e}. Inspect logs in {directory}; repair only the selected task.'
                print(f'[FAIL] {feedback}', flush=True)
                if attempt < args.max_retries and not args.silent: play('retry')
        if not success: raise Stop(f'Retry limit reached for {task.id}. Inspect {base}; work preserved.')
        # Controller, not developer, owns progress and checkbox. No hidden completion.
        if taskfile.read_text() != original: raise Stop('Task list changed unexpectedly')
        updated = re.sub(rf'^- \[ \] {task.id}\b', f'- [x] {task.id}', original, count=1, flags=re.M)
        entry = f'## {task.id} — {stamp()}\n\nDeveloper: {dev["summary"]}\n\nReviewer: {review["summary"]}\n\nIndependent checks: {count} commands passed (including any expected-negative probes); see local logs.\n\nEvidence: `{directory.relative_to(ROOT)}` (local logs)\n\n' + '\n'.join(f'- {x}' for x in dev['evidence'])
        if decision:
            entry += '\n\nHuman decision: ' + json.dumps(decision, ensure_ascii=False)
        prior_progress = progress.read_text() if progress.exists() else ''
        bookkeeping = {f'{feature_dir}/tasks.md': updated,
                       f'{feature_dir}/progress.md': prior_progress + '\n' + entry + '\n'}
        if guard(checkout, head, baselines, roots, feature) != reviewed:
            raise Stop('Reviewed diff changed before finalization.')
        message = f'{task.id}: {task.text.splitlines()[0].split(task.id, 1)[1].strip()[:100]}'
        journal = checkout.prepare(journal_path, identity, reviewed, bookkeeping, message, baselines)
        head = checkout.finish(journal)
        done.add(task.id)
        statefile.unlink(missing_ok=True)
        journal_path.unlink()
        print(f'[TASK_DONE] {task.id}: {len(done)}/{len(tasks)}', flush=True)
        if not args.silent and len(done) < len(tasks): play('task-complete')
    if len(done) == len(tasks):
        print('[FEATURE_COMPLETE] All tasks marked complete; review before merging.', flush=True)
        if not args.silent: play('feature-complete')
    return 0


if __name__ == '__main__':
    try: sys.exit(main())
    except (Stop, OSError, subprocess.CalledProcessError, ValueError) as e:
        print(f'[STOP] {e}', file=sys.stderr, flush=True)
        if not any(flag in sys.argv[1:] for flag in ('--silent', '--status', '--dry-run', '--features', '--doctor')):
            play(stop_sound(e))
        sys.exit(2)
    except KeyboardInterrupt:
        print('\n[STOP] Interrupted. Inspect local changes before resuming.', file=sys.stderr); sys.exit(130)
