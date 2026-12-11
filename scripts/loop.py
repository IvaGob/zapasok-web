#!/usr/bin/env python3
"""Bounded, single-task Codex loop for zapasOk feature specifications (Linux, Python 3.10+)."""
import argparse
import hashlib
import json
import os
import re
import shutil
import signal
import sqlite3
import subprocess
import sys
import time
import uuid
from contextlib import nullcontext
from dataclasses import dataclass
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

sys.dont_write_bytecode = True

from notifications import Notifier, play, stop_sound
import ralph_config
import ralph_verify
import ralph_human
import ralph_recovery
from ralph_stats import Attempt, Statistics
from ralph_outcomes import Failure, Outcome, TRANSIENT, retry_delay, terminal
from ralph_state import Checkout, Stop, load_state, write_state

ROOT = Path(__file__).resolve().parent.parent
SDD = ROOT / '.sdd'
LINE = re.compile(r'^- \[([ xX])\] (T\d{3})\b[^\n]*', re.M)
ID = re.compile(r'\bT\d{3}\b')
class Failed(Stop): pass


class CommandTimeout(Failed): pass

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


def run(cmd, log, timeout, env=None, input_text=None, expected=0, *, diagnostic=None):
    print(f'[RUN] {" ".join(cmd)}  -> {log.name}', flush=True)
    log.parent.mkdir(parents=True, exist_ok=True)
    if log.is_symlink():
        raise Stop(f'Unexpected symlink: {log}')
    if diagnostic and diagnostic.is_symlink():
        raise Stop(f'Unexpected symlink: {diagnostic}')
    exit_record = log.with_name(log.name + '.exit.json')
    with log.open('w') as out, (diagnostic.open('w') if diagnostic else nullcontext(subprocess.STDOUT)) as err:
        try:
            proc = subprocess.Popen(cmd, cwd=ROOT, env=env, stdin=subprocess.PIPE if input_text is not None else subprocess.DEVNULL,
                                    stdout=out, stderr=err, text=True, start_new_session=True)
        except OSError as exc:
            if diagnostic:
                raise Failure(Outcome.CLI_ERROR, f'Cannot launch Codex; see {log}') from exc
            raise
        try:
            proc.communicate(input_text, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            kill_group(proc)
            if diagnostic:
                raise terminal(log, diagnostic, proc.returncode, timed_out=True) from exc
            raise CommandTimeout(f'Timeout: {cmd}; see {log}') from exc
        finally:
            # Do not leave any children of this owned command running.
            kill_group(proc)
            write_state(exit_record, {'exit_code': proc.returncode, 'expected': expected})
    rc = proc.returncode
    if diagnostic:
        error = terminal(log, diagnostic, rc)
        if error:
            raise error
    if rc != expected:
        raise Failed(f'Exit {rc}, expected {expected}: {cmd}; see {log}')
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


def guard(checkout, head, baselines, roots, feature, adoption=None):
    checkout.assert_unstaged(head)
    snapshot = checkout.snapshot(head)
    approved = adoption or {}
    bad = protected(set(snapshot) - approved.keys(), feature)
    if (bad or baseline_snapshot(checkout, roots) != (baselines | approved)
            or any(snapshot.get(name) != value for name, value in approved.items())):
        raise Stop(f'Protected files or baselines changed: {bad}; inspect manually.')
    return snapshot


def codex(role, task, feature, directory, timeout, args, env, images, context=''):
    directory.mkdir(parents=True, exist_ok=True)
    statuses = ['PASS', 'FAIL', 'BLOCKED', 'NEEDS_APPROVAL']
    schema = {
        'type': 'object',
        'properties': {
            'task_id': {
                'type': 'string',
                'enum': [task.id],
                'description': 'Exact selected task ID. No additional text.'
            },
            'status': {
                'type': 'string',
                'enum': statuses
            },
            'summary': {
                'type': 'string'
            },
            'changed_files': {
                'type': 'array',
                'items': {'type': 'string'}
            },
            'evidence': {
                'type': 'array',
                'items': {'type': 'string'}
            },
            'blockers': {
                'type': 'array',
                'items': {'type': 'string'}
            }
        },
        'required': [
            'task_id',
            'status',
            'summary',
            'changed_files',
            'evidence',
            'blockers'
        ],
        'additionalProperties': False
    }
    schema_path = directory / 'schema.json'; schema_path.write_text(json.dumps(schema))
    result = directory / f'{role}.json'
    prompt = (
    (SDD / 'prompts' / f'{role}.md').read_text()
    + f'\nActive feature: specs/{feature}\n'
    + f'Selected task ID: {task.id}\n'
    + f'Selected task:\n{task.text}\n'
    + f'Evidence directory: {directory}\n'
    + f'{context}\n'
    + '\nSTRUCTURED OUTPUT REQUIREMENTS:\n'
    + f'- Return task_id exactly as "{task.id}".\n'
    + '- Never include the task description in task_id.\n'
    + '- Use a brief summary and list actual checks or evidence paths in evidence.\n'
    + '- Put informational notes in summary. Blockers are unresolved issues only.\n'
    + '- PASS requires empty blockers and non-empty evidence.\n'
    )
    command = ['codex', '--ask-for-approval', 'never', 'exec', '--sandbox', 'workspace-write' if role != 'review' else 'read-only',
               '--json', '--output-schema', str(schema_path), '--output-last-message', str(result)]
    if role != 'review' and args.allow_network:
        command += ['-c', 'sandbox_workspace_write.network_access=true']
    for image in images:
        command += ['--image', str(ralph_config.image_path(ROOT, image))]
    command += ['-']
    run(command, directory / f'{role}.log', timeout, env, prompt,
        diagnostic=directory / f'{role}.stderr.log')
    data = read_agent_result(args, task, role, result, statuses)
    print(f'[{role}] {data["status"]}: {data.get("summary", "")}', flush=True)
    return data


def read_agent_result(args, task, role, result, statuses):
    try:
        ralph_config.safe_path(
            ROOT, result.relative_to(ROOT).as_posix(), file=True
        )
        raw = result.read_text()
        fenced = re.fullmatch(r'\s*```(?:json)?[ \t]*\n(.*?)\n```\s*', raw, re.S)
        data = json.loads(fenced[1] if fenced else raw)
    except (Stop, OSError, ValueError) as e:
        raise invalid_output(args, role, result) from e

    normalized = ['removed JSON code fence'] if fenced else []
    if isinstance(data, dict) and isinstance(data.get('task_id'), str):
        raw_id = data['task_id']
        selected_line = task.text.splitlines()[0].split(task.id, 1)[1].strip()
        if raw_id != task.id and raw_id.strip() in (task.id, f'{task.id} {selected_line}'):
            data['task_id'] = task.id
            normalized.append('restored exact selected task ID')

    # Validate the structured result.
    if (
        not isinstance(data, dict)
        or data.get('task_id') != task.id
        or data.get('status') not in statuses
        or not isinstance(data.get('summary'), str)
        or any(
            not isinstance(data.get(key), list)
            or not all(isinstance(x, str) for x in data[key])
            for key in ('changed_files', 'evidence', 'blockers')
        )
    ):
        raise invalid_output(args, role, result)

    if data['status'] == 'PASS':
        if not any(item.strip() for item in data['evidence']):
            raise invalid_output(args, role, result)
        # An explicitly informational entry is part of the summary contract.
        # Ambiguous text remains a blocker regardless of its wording.
        notes = [item for item in data['blockers'] if item.startswith('INFO: ')]
        if notes:
            data['blockers'] = [item for item in data['blockers'] if item not in notes]
            normalized.append('removed explicitly informational blocker entries')
        if data['blockers']:
            raise Failure(Outcome.BLOCKED, f'PASS contains unresolved blockers; see {result}')
    if normalized:
        write_state(result.with_suffix('.normalized.json'), {
            'changes': normalized, 'result': data,
        })

    return data


def invalid_output(args, role, result):
    detail = f'Invalid structured {role} result; see {result}'
    if args.autopilot:
        return Failure(Outcome.INVALID_OUTPUT, detail)
    return Failed(detail)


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
    inspection.add_argument('--stats', action='store_true', help='show persisted execution statistics')
    inspection.add_argument('--approvals', action='store_true', help='show recorded human decisions')
    inspection.add_argument('--status', action='store_true')
    inspection.add_argument('--dry-run', action='store_true')
    ap.add_argument('--all', action='store_true'); ap.add_argument('--silent', action='store_true')
    ap.add_argument('--allow-network', action='store_true', help='opt in to Codex developer sandbox network access')
    ap.add_argument('--max-retries', type=int, help='additional attempts per task (0–3)')
    ap.add_argument('--autopilot', action='store_true', help='enable bounded autonomous recovery')
    ap.add_argument('--max-recoveries', type=int, default=1, help='Recovery Agent invocations per task (0–3)')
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
    if not 0 <= args.max_recoveries <= 3:
        ap.error('max recoveries must be 0–3')
    max_iterations = execution.get('max_iterations', 30)
    read_only = args.status or args.dry_run or args.features or args.doctor or args.approvals or args.stats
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
    allow_completed = legacy is not None or args.resume or args.autopilot
    feature = ralph_config.select(entries, queues, owners, args.feature, branch, read_only or allow_completed)
    tasks = queues[feature]
    print(f'{feature}: {sum(task.done for task in tasks)}/{len(tasks)} complete')
    pending = [task for task in tasks if not task.done]
    if pending:
        print(f'Next: {pending[0].text.splitlines()[0]}')
    if args.stats:
        statistics(feature).report(len(tasks) - len(pending), len(tasks))
    if args.approvals:
        metadata = ralph_config.safe_path(Path(git('rev-parse', '--absolute-git-dir')), f'ralph/{feature}')
        historical = ralph_human.foundation_approval(ROOT, feature, tasks)
        ralph_human.report(metadata / 'human-decisions.json', historical)
    if read_only:
        return 0
    feature_dir = f'specs/{feature}'
    ralph_config.safe_path(ROOT, f'.sdd/logs/{feature}')
    metadata = ralph_config.safe_path(Path(git('rev-parse', '--absolute-git-dir')), f'ralph/{feature}')
    if not pending and not any((metadata / name).exists() for name in ('finalization.json', 'active.json')):
        if args.approve or args.feedback:
            raise Stop('No incomplete task can accept a human decision.')
        return 0
    if any(key in os.environ for key in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR',
                                         'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
                                         'GIT_NAMESPACE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS')):
        raise Stop('Clear Git repository/index override variables before execution.')
    checkout = Checkout(ROOT)
    if args.autopilot:
        def interrupt(signum, frame):
            raise KeyboardInterrupt
        signal.signal(signal.SIGTERM, interrupt)
    with checkout.lock():
        current = ralph_config.load(ROOT, parse_tasks)
        selected = ralph_config.select(current[1], current[2], current[3], args.feature,
                                       checkout.branch.removeprefix('refs/heads/'), allow_completed)
        if selected != feature or current != (global_cfg, entries, queues, owners, legacy):
            raise Stop('Feature selection or configuration changed during preflight.')
        if metadata != ralph_config.safe_path(Path(checkout.git_dir), f'ralph/{feature}'):
            raise Stop('Git worktree metadata changed during preflight.')
        notifier = Notifier(global_cfg.get('notifications', {}), args.silent, feature,
                            pending[0].id if pending else '')
        try:
            return execute(args, checkout, feature, feature_dir, metadata, global_cfg, entries[feature], tasks, notifier)
        except KeyboardInterrupt:
            if args.autopilot:
                notifier.send('task-failed')
            raise
        except (Stop, OSError, subprocess.CalledProcessError, sqlite3.Error, ValueError) as exc:
            notifier.send(stop_sound(exc))
            raise


def statistics(feature):
    return Statistics(ROOT, feature)


def execute(args, checkout, feature, feature_dir, metadata, global_cfg, profile, tasks, notifier):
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
    stats = statistics(feature)
    roots = global_cfg['verification']['baseline_roots']
    journal = load_state(journal_path)
    if journal is not None:
        if not (args.resume or args.autopilot) or args.approve or args.feedback:
            raise Stop('Finalization pending; inspect Git and the journal, then use --resume.')
        if journal['identity']['feature'] != feature:
            raise Stop('Finalization journal feature mismatch.')
        if baseline_snapshot(checkout, roots) != journal['baselines']:
            raise Stop('Approved baseline state changed since finalization was prepared.')
        recovery_started = time.monotonic()
        commit = checkout.finish(journal)
        recovery_elapsed = time.monotonic() - recovery_started
        notifier.task = journal['identity']['task']
        notifier.send('loop-resume')
        if 'statistics' in journal:
            stats.complete(*journal['statistics'], commit, resumed_time=recovery_elapsed)
        statefile.unlink(missing_ok=True)
        journal_path.unlink()
        print(f'[TASK_DONE] Recovered local commit {commit}')
        return 0
    state = load_state(statefile)
    policy = json.dumps([global_cfg, profile], sort_keys=True)
    checkpoints = profile.get('checkpoints', {})
    head = checkout.head()
    baselines = baseline_snapshot(checkout, roots)
    decision_task = args.approve or args.feedback
    if state and state.get('phase') == 'manual-commit':
        if not args.resume or decision_task:
            raise Stop('Inspect the reviewed manual baseline checkpoint and use --resume after committing.')
        checkpoint = checkpoints.get(state['identity']['task'], {})
        recovery_started = time.monotonic()
        commit = ralph_human.verify_manual_commit(checkout, state, taskfile, progress, baselines, policy, checkpoint)
        recovery_elapsed = time.monotonic() - recovery_started
        notifier.task = state['identity']['task']
        notifier.send('loop-resume')
        stats.stop(state['run'], state['identity']['task'], f'{state["checkpoint"]["id"]}-manual-commit', state['attempt'])
        stats.complete(state['run'], state['identity']['task'], state['attempt'], commit,
                       resumed_time=recovery_elapsed)
        statefile.unlink()
        print(f'[TASK_DONE] Validated human baseline commit {commit}')
        return 0
    archived = False
    if args.autopilot and state and not decision_task:
        result = ralph_recovery.archive_stale(
            checkout, feature, statefile, state, tasks, head, policy, taskfile.relative_to(ROOT),
            baselines, checkpoints)
        if result:
            path, elapsed = result
            stats.recovery(state['run'], state['identity']['task'], state.get('attempt', 0),
                           'deterministic', 'stale-state', '', 'archived', elapsed)
            print(f'[RECOVERY] Archived stale state at {path}', flush=True)
            state, archived = None, True
    if not pending:
        if state:
            raise Stop('Active state remains for a completed task. Inspect the checkout and checkpoint.')
        return 0

    def identity_for(task):
        revision = hashlib.sha256((policy + '\0' + taskfile.read_text()).encode()).hexdigest()
        return checkout.identity(feature, task.id, head, revision)

    task = pending[0]
    if not set(task.deps) <= done:
        raise Failure(Outcome.BLOCKED, f'Unmet prerequisites: {task.id}')
    identity = identity_for(task)
    if args.resume and not state and not archived:
        raise Stop('No resumable execution state for the selected feature.')
    if state:
        if 'baselines' not in state:
            raise Stop('Active state predates scoped checkpoints. Reconcile it with the controller that created it.')
        if not (args.resume or args.autopilot):
            raise Stop('Dirty worktree or active state. Inspect the run and use --resume where applicable.')
        if state.get('identity') != identity:
            raise Stop('Resume state mismatch: checkout, task, policy or working files changed.')
    scope = state.get('checkpoint') if state else None
    if args.autopilot and state and state.get('outcome') in ralph_recovery.TERMINAL and not args.resume:
        raise Failure(Outcome(state['outcome']), 'Resolve the recorded Codex constraint before using --resume.')
    if args.autopilot and state and state.get('phase') == 'finalize':
        raise Stop('Interrupted before writing the finalization journal. Inspect the reviewed checkout.')
    if args.autopilot and state and state.get('snapshot') is None:
        raise Stop('No trustworthy stop snapshot. Verify the prior process has stopped and inspect the changes.')
    adoption = None
    if scope and scope['mode'] == 'manual_baseline':
        checkpoint = checkpoints[task.id]
        if (ralph_human.candidates(checkout, checkpoint) != scope['candidate_hashes']
                or not ralph_verify.matches(ROOT, scope.get('artifacts', {}))):
            raise Stop('Checkpoint candidate hashes changed; inspect and restore the reviewed candidates.')
        if args.approve == task.id:
            adoption = {name: value for name, value in scope['candidate_hashes'].items()
                        if state['baselines'].get(name) != value}
            baselines = state['baselines']
    snapshot = guard(checkout, head, baselines, roots, feature, adoption)
    if adoption:
        expected = state['snapshot'] | adoption
    else:
        expected = state.get('snapshot') if state else None
    if state and (snapshot != expected or baselines != state.get('baselines', baselines)):
        raise Stop('Resume state mismatch: checkout, task, policy or working files changed.')
    if snapshot and not state:
        if (SDD / 'logs' / 'active.json').exists():
            raise Stop('Legacy dirty execution state requires reconciliation with the v1 controller.')
        raise Stop('Dirty worktree or active state. Inspect the run and use --resume where applicable.')
    decision = None
    blocked_feedback = (args.feedback == task.id and state is not None and not scope
                        and state.get('phase') == 'implement' and state.get('outcome') == 'BLOCKED'
                        and task.id not in checkpoints)
    if blocked_feedback:
        budget = state.get('recovery')
        used = budget['normal'] if budget else state['attempt'] - 1
        if used >= args.max_retries or (budget and budget['stage'] != 'normal'):
            raise Stop('Normal Developer retry budget exhausted.')
    if decision_task:
        if decision_task != task.id or not (scope or blocked_feedback):
            raise Stop('Human decision requires matching active task and checkpoint.')
        if args.approve and scope['mode'] == 'manual_baseline' and not adoption:
            raise Stop('Manual adoption requires at least one changed baseline.')
    elif scope:
        stats.stop(state['run'], task.id, scope['id'], scope['attempt'] or None)
        notifier.send('loop-resume')
        print(f'[NEEDS_APPROVAL] {task.id} — {scope["instruction"]}', flush=True)
        if args.autopilot:
            notifier.send('needs-approval')
        return 3

    for task_id, checkpoint in checkpoints.items():
        if task_id in done and checkpoint['mode'] == 'manual_baseline':
            if not progress.is_file() or not re.search(rf'^## {task_id}\b', progress.read_text(), re.M):
                raise Stop(f'{task_id} is checked but human approval evidence is missing from progress.md.')
            for name in checkpoint['baseline_paths']:
                ralph_config.safe_path(ROOT, name, file=True)

    metadata.mkdir(parents=True, exist_ok=True)

    def checkpoint_stop(active, task, mode, instruction, observed, **evidence):
        scope = {'id': uuid.uuid4().hex, 'mode': mode, 'instruction': instruction,
                 'attempt': active.get('attempt', 0), 'snapshot': observed, **evidence}
        write_state(statefile, {**active, 'snapshot': observed, 'baselines': baselines,
                                'checkpoint': scope, 'outcome': Outcome.NEEDS_APPROVAL.value})
        stats.stop(active['run'], task.id, scope['id'], active.get('attempt'))
        print(f'[NEEDS_APPROVAL] {task.id} — {instruction}', flush=True)
        notifier.send('needs-approval')
        return 3

    def check_configured(task, identity, prior):
        checkpoint = checkpoints.get(task.id)
        if not checkpoint or prior:
            return None
        initial = {'identity': identity, 'run': uuid.uuid4().hex}
        if checkpoint['mode'] == 'controller':
            return checkpoint_stop(initial, task, 'controller', checkpoint['instruction'], {})
        if 'candidates' not in checkpoint:
            raise Stop(f'{task.id} uses the historical baseline procedure. Configure a new candidate checkpoint for new baseline adoption.')
        return None

    notifier.send('loop-resume' if args.resume or state else 'loop-start')
    handoff = check_configured(task, identity, state)
    if handoff is not None:
        return handoff
    for exe, expected in global_cfg['toolchain'].items():
        got = subprocess.check_output([exe, '--version'], text=True).strip()
        if got != expected:
            raise Stop(f'{exe}: expected {expected}, got {got}')
    if not shutil.which('codex'):
        raise Failure(Outcome.CLI_ERROR, 'codex not in PATH')
    env = os.environ.copy()
    for key in ('NODE_ENV', 'VITE_USE_MOCKS', 'VITE_MOCK_ROLE'):
        env.pop(key, None)
    env.update({'CI': 'true', 'NPM_CONFIG_CACHE': str(SDD / 'artifacts/npm-cache'),
                'PLAYWRIGHT_BROWSERS_PATH': str(SDD / 'artifacts/browsers')})
    if decision_task:
        if scope:
            stats.stop(state['run'], task.id, scope['id'], scope['attempt'] or None)
        decision = ralph_human.record(decisions_path, state, 'approval' if args.approve else 'feedback',
                                      args.reason, stamp)
    limit = min(len(tasks), global_cfg['execution'].get('max_iterations', 30)) if args.all else args.iterations
    for task in pending[:limit]:
        notifier.task = task.id
        if not set(task.deps) <= done: raise Failure(Outcome.BLOCKED, f'Unmet prerequisites: {task.id}')
        identity = identity_for(task)
        prior = state if state and state['identity'] == identity else {}
        handoff = check_configured(task, identity, prior)
        if handoff is not None:
            return handoff
        checkpoint = checkpoints.get(task.id, {})
        manual = checkpoint.get('mode') == 'manual_baseline'
        task_decision = (decision or prior.get('decision')) if prior else None
        images = ralph_config.task_images(profile, task.id)
        timeout = global_cfg['execution']['codex_timeout_seconds']
        run_id = prior.get('run') or uuid.uuid4().hex
        active = {'identity': identity, 'run': run_id, 'snapshot': None, 'baselines': baselines,
                  'decision': task_decision}
        autonomous = (args.autopilot or blocked_feedback) and not adoption
        if prior.get('recovery'):
            active['recovery'] = prior['recovery']
        elif autonomous:
            active['recovery'] = {
                'normal': 0, 'invocations': 0, 'infrastructure': 0,
                'stage': 'normal', 'failures': [],
            }
        recovery = active.get('recovery')
        step = 'initial'
        if autonomous and prior.get('outcome') and not scope:
            step = recovery.get('next')
            if not prior.get('recovery') or prior['outcome'] in ralph_recovery.TERMINAL and args.resume:
                # Adopt legacy stop evidence without replaying its previous retry budget.
                code = Outcome(prior['outcome'])
                if not recovery['failures']:
                    recovery['normal'] = max(0, prior.get('attempt', 1) - 1)
                    ralph_recovery.record_failure(
                        {**prior, 'recovery': recovery}, Failure(code, prior.get('feedback', code.value)))
                if code in ralph_recovery.REPAIRABLE and not prior.get('recovery'):
                    step = ralph_recovery.next_step(recovery, Failure(code, '', retryable=True),
                                                    recovery['failures'][-1], args)
                elif code in ralph_recovery.INFRASTRUCTURE or code.value in ralph_recovery.TERMINAL and args.resume:
                    step = 'infrastructure' if recovery['infrastructure'] < 3 else None
            if blocked_feedback:
                step = 'normal'
            if not step:
                raise Stop('Autopilot has no safe retries remaining for the recorded failure.')
        original = taskfile.read_text()
        base = ralph_config.safe_path(ROOT, f'.sdd/logs/{feature}/runs/{run_id}/{task.id}')
        decision_context = ''
        if task_decision:
            decision_context = ('\nHuman decision for this selected task (scope-limited):\n'
                                + json.dumps({key: task_decision[key] for key in ('kind', 'reason')
                                              if key in task_decision}, ensure_ascii=False)
                                + '\nFollow this decision within the approved task scope. It is not a test or review waiver. '
                                  'Do not modify approved docs or baselines. Report any remaining blockers or conflicts.\n')
        if manual:
            decision_context += ('\nManual baseline checkpoint. Prepare candidate evidence only at the configured paths. '
                                 'During preliminary candidate verification and review, return PASS if the '
                                 'current criteria are met. Future human adoption is expected and is not a '
                                 'blocker. Report any actual unresolved decision or defect. The human alone '
                                 'adopts baselines and commits. Configuration: '
                                 + json.dumps(checkpoint, ensure_ascii=False))
        feedback = prior.get('feedback', '')
        transient_retries = 0
        attempt = prior.get('attempt', 0)
        retry = 0
        replay = prior.get('replay') if autonomous else None
        if replay and not isinstance(replay, dict):
            raise Stop('Legacy replay is missing evidence hashes. Reconcile its active state manually.')
        if autonomous and step == 'infrastructure' and prior.get('retry_at'):
            remaining = prior['retry_at'] - time.time()
            if remaining > 0:
                time.sleep(min(remaining, global_cfg['execution'].get('backoff_cap_seconds', 30)))
        expected_snapshot = snapshot if prior else {}
        while True:
            if guard(checkout, head, baselines, roots, feature, adoption) != expected_snapshot:
                raise Stop('Worktree changed before attempt.')
            attempt += 1
            directory = base / f'attempt-{attempt}'
            role = 'implement'
            if autonomous:
                recovery.pop('next', None)
                if step == 'recovery':
                    if recovery['invocations'] >= args.max_recoveries:
                        raise Stop('Recovery Agent budget exhausted.')
                    recovery['invocations'] += 1
                    recovery['stage'] = 'recovery'
                    role = 'recovery'
                elif step == 'infrastructure':
                    recovery['infrastructure'] += 1
                elif step == 'normal':
                    if recovery['normal'] >= args.max_retries:
                        raise Stop('Normal Developer retry budget exhausted.')
                    recovery['normal'] += 1
                elif step == 'followup':
                    recovery['stage'] = 'followup'
                if step != 'infrastructure':
                    replay = None
            active.update(attempt=attempt, phase='verify' if adoption else role, snapshot=None)
            write_state(statefile, active)
            directory.mkdir(parents=True)
            timing = Attempt(stats, run_id, task.id, attempt, active['phase'], retry > 0 or step != 'initial')
            dev = review = None
            source_attempt = attempt
            source_role = role
            recovery_event = None
            if autonomous and step != 'initial':
                last = recovery['failures'][-1]
                kind = 'agent' if step == 'recovery' else 'deterministic' if step == 'infrastructure' else 'retry'
                recovery_event = (run_id, task.id, attempt, kind, last['outcome'], last['fingerprint'])
                stats.recovery(*recovery_event, 'started', 0)
            print(f'\n=== {task.id} / attempt {attempt} ===', flush=True)
            try:
                if adoption:
                    dev = None
                elif autonomous and replay:
                    source_attempt, source_role = replay['attempt'], replay['role']
                    source = base / f'attempt-{source_attempt}' / f'{source_role}.json'
                    if (not ralph_verify.matches(ROOT, replay['implementation'])
                            or not ralph_verify.matches(ROOT, replay['artifacts'])):
                        raise Stop('Implementation evidence or verified artifacts changed since the previous attempt.')
                    dev = read_agent_result(args, task, source_role, source, ('PASS',))
                else:
                    context = (ralph_recovery.recovery_context(expected_snapshot, active)
                               if role == 'recovery' else feedback)
                    if role == 'recovery':
                        dev = timing.recover(codex, role, task, feature, directory, timeout, args, env, images,
                                             decision_context + context, usage_log=directory / 'recovery.log')
                    else:
                        dev = timing.measure('implement', codex, role, task, feature, directory, timeout,
                                             args, env, images, decision_context + context,
                                             usage_log=directory / 'implement.log')
                ralph_config.safe_path(ROOT, directory.relative_to(ROOT).as_posix())
                observed = guard(checkout, head, baselines, roots, feature, adoption)
                if dev and dev['status'] in ('BLOCKED', 'NEEDS_APPROVAL'):
                    raise Failure(Outcome(dev["status"]), f'{dev["summary"]}; {directory}')
                if dev and dev['status'] != 'PASS':
                    raise Failed(dev['summary'])
                implemented = observed
                implementation_result = base / f'attempt-{source_attempt}' / f'{source_role}.json'
                implementation_files = ralph_verify.hashes(
                    ROOT, [implementation_result.relative_to(ROOT).as_posix()]) if dev else {}
                candidate_checks = checkpoint.get('candidate_checks') if not adoption else None
                artifacts = ralph_verify.artifacts(global_cfg, profile, task.id, done,
                                                   candidate_checks, checkpoint if manual else {})
                candidate_hashes = (ralph_human.candidates(checkout, checkpoint)
                                    if manual and not candidate_checks else {})
                verification = replay.get('verification') if replay else None
                active['phase'] = 'verify'
                write_state(statefile, active)
                if verification and (
                    not ralph_verify.matches(ROOT, verification['files'])
                    or (manual and ralph_human.candidates(checkout, checkpoint) != verification['candidates'])
                ):
                    raise Stop('Verified evidence or candidate hashes changed before replay.')
                if not verification:
                    try:
                        count = timing.measure('verify', ralph_verify.verify, ROOT, task.id, done, directory,
                                               global_cfg, profile, env, run, smoke, Failed,
                                               candidate_checks=candidate_checks)
                    except (Failed, Failure):
                        raise
                    except (Stop, OSError, ValueError) as exc:
                        raise Failure(Outcome.VALIDATION_FAILED, str(exc)) from exc
                    reviewed = guard(checkout, head, baselines, roots, feature, adoption)
                    if reviewed != implemented:
                        raise Stop('Worktree changed during independent verification.')
                    if manual:
                        verified = ralph_human.candidates(checkout, checkpoint)
                        if not candidate_checks and verified != candidate_hashes:
                            raise Stop('Checkpoint candidate hashes changed during verification.')
                        candidate_hashes = verified
                    if adoption and not ralph_verify.matches(ROOT, scope.get('artifacts', {})):
                        raise Stop('Checkpoint candidate artifacts changed during verification.')
                    if not ralph_verify.matches(ROOT, implementation_files):
                        raise Stop('Implementation evidence changed during verification.')
                    files = implementation_files | ralph_verify.hashes(ROOT, [
                        *artifacts, *(path.relative_to(ROOT).as_posix() for path in directory.glob('*.log')),
                        *(path.relative_to(ROOT).as_posix() for path in directory.glob('*.exit.json')),
                    ])
                    verification = {'count': count, 'files': files, 'artifacts': artifacts,
                                    'candidates': candidate_hashes, 'directory': directory.relative_to(ROOT).as_posix()}
                else:
                    reviewed = implemented
                    count, candidate_hashes = verification['count'], verification['candidates']
                    write_state(directory / 'verification-replay.json', verification)
                active['phase'] = 'review'
                write_state(statefile, active)
                review = timing.measure('review', codex, 'review', task, feature, directory, timeout, args, env, images,
                               decision_context + ('Review the human-proposed adoption against the exact candidate bytes. ' if adoption
                                                   else f'Implementation result: {implementation_result}. ')
                               + f'Independent verification passed {count} checks. Evidence: {verification["directory"]}. '
                               + 'Use the local evidence only as needed. '
                               + (' Review candidate files and the exact tracked diff. Check baseline changes against '
                                  'the configured candidate files without writing to the checkout.' if manual else ''),
                               usage_log=directory / 'review.log')
                observed = guard(checkout, head, baselines, roots, feature, adoption)
                if observed != reviewed:
                    raise Stop('Worktree changed during review.')
                if not ralph_verify.matches(ROOT, verification['files']):
                    raise Stop('Verification evidence or artifacts changed during review.')
                if manual and ralph_human.candidates(checkout, checkpoint) != candidate_hashes:
                    raise Stop('Checkpoint candidate hashes changed during review.')
                if review['status'] in ('BLOCKED', 'NEEDS_APPROVAL'):
                    raise Failure(Outcome(review["status"]), f'{review["summary"]}; {directory}')
                if review['status'] != 'PASS': raise Failed(review['summary'])
                if recovery_event:
                    stats.recovery(*recovery_event, 'verified-and-reviewed', timing.elapsed())
                break
            except (Failed, Failure, KeyboardInterrupt) as exc:
                interrupted = isinstance(exc, KeyboardInterrupt)
                if interrupted and not autonomous:
                    timing.finish('INTERRUPTED')
                    raise
                observed = guard(checkout, head, baselines, roots, feature, adoption)
                phase = active['phase']
                if phase == 'verify' and observed != implemented:
                    raise Stop('Worktree changed during independent verification.') from exc
                if phase == 'review' and observed != reviewed:
                    raise Stop('Worktree changed during review.') from exc
                if phase == 'review' and (
                    not ralph_verify.matches(ROOT, verification['files'])
                    or (manual and ralph_human.candidates(checkout, checkpoint) != candidate_hashes)
                ):
                    raise Stop('Verified evidence or candidate hashes changed during review.') from exc
                outcomes = {'implement': Outcome.IMPLEMENTATION_FAILED, 'recovery': Outcome.IMPLEMENTATION_FAILED,
                            'verify': Outcome.VALIDATION_FAILED, 'review': Outcome.REVIEW_FAILED}
                if interrupted:
                    error = Failure(Outcome.INTERRUPTED, 'Controller interrupted after stopping its command')
                elif autonomous and isinstance(exc, CommandTimeout):
                    error = Failure(Outcome.TIMEOUT, str(exc))
                else:
                    error = exc if isinstance(exc, Failure) else Failure(outcomes[phase], str(exc), retryable=True)
                timing.finish(error.outcome.value)
                feedback = (f'Previous attempt {attempt}: {error.outcome.value}. Inspect local evidence in '
                            f'{directory}; preserve valid changes and repair only the selected task.')
                if recovery_event:
                    stats.recovery(*recovery_event, error.outcome.value, timing.elapsed())
                if autonomous:
                    failure = ralph_recovery.record_failure(active, error, review if phase == 'review' else dev)
                    if phase == 'verify':
                        check = re.search(r'check-(\d+)\.log', error.detail)
                        if check:
                            checks, _ = ralph_verify.selected_checks(global_cfg, profile, task.id, done, candidate_checks)
                            index = int(check[1]) - 1
                            if 0 <= index < len(checks):
                                failure['command'] = checks[index].get('argv')
                    write_state(directory / 'failure.json', failure)
                if error.outcome == Outcome.NEEDS_APPROVAL and not adoption:
                    return checkpoint_stop(active, task, 'advisory', str(error), observed,
                                           evidence=directory.relative_to(ROOT).as_posix())
                if autonomous:
                    step = ralph_recovery.next_step(recovery, error, failure, args)
                    if step == 'infrastructure' and phase == 'recovery':
                        # An actual Recovery Agent session consumes its invocation even if interrupted.
                        step = 'followup'
                    delay = retry_delay(error, recovery['infrastructure'], global_cfg['execution'])
                    if delay is None or not args.autopilot:
                        step = None
                    recovery['next'] = step
                    replay = None
                    if phase in ('verify', 'review') and (
                        step == 'infrastructure' or error.outcome.value in ralph_recovery.TERMINAL
                    ):
                        replay = {'attempt': source_attempt, 'role': source_role,
                                  'implementation': implementation_files,
                                  'artifacts': ralph_verify.hashes(ROOT, artifacts),
                                  'verification': verification if phase == 'review' else None}
                    write_state(statefile, {**active, 'snapshot': observed, 'feedback': feedback,
                                            'outcome': error.outcome.value, 'replay': replay,
                                            'retry_at': time.time() + delay if step and delay else None})
                    if interrupted:
                        raise
                    if not step:
                        if error.outcome in ralph_recovery.INFRASTRUCTURE | ralph_recovery.REPAIRABLE:
                            raise Failure(error.outcome, f'{error.detail}; no safe automatic retries remain')
                        raise error
                    print(f'[RECOVERY] {step}: {failure["fingerprint"]} ({error.outcome.value})', flush=True)
                    notifier.send('retry')
                    if delay:
                        timing.pause(delay)
                    expected_snapshot = observed
                    retry += 1
                    continue
                resumable = prior if adoption else {**active, 'snapshot': observed}
                write_state(statefile, {**resumable, 'attempt': attempt, 'feedback': feedback,
                                        'outcome': error.outcome.value})
                if (not error.retryable or retry == args.max_retries
                        or adoption and error.outcome not in TRANSIENT):
                    raise error
                delay = retry_delay(error, transient_retries, global_cfg['execution'])
                if delay is None:
                    raise Failure(error.outcome, f'Retry-After {error.retry_after}s exceeds the backoff cap; {directory}')
                print(f'[RETRY] {feedback} Delay: {delay}s.', flush=True)
                notifier.send('retry')
                if delay:
                    transient_retries += 1
                    timing.pause(delay)
                expected_snapshot = observed
                retry += 1
            except (Stop, OSError, ValueError, subprocess.SubprocessError):
                timing.finish(Outcome.BLOCKED.value)
                if recovery_event:
                    stats.recovery(*recovery_event, 'blocked', timing.elapsed())
                raise
        if manual:
            timing.finish(Outcome.NEEDS_APPROVAL.value)
            if adoption:
                write_state(statefile, {**active, 'phase': 'manual-commit', 'snapshot': reviewed,
                                        'checkpoint': scope, 'baselines': baselines | adoption, 'policy': policy,
                                        'progress': progress.read_text() if progress.exists() else ''})
                stats.stop(run_id, task.id, f'{scope["id"]}-manual-commit', attempt)
                print(f'[NEEDS_APPROVAL] {task.id} — Reviewed. Record the approval evidence and candidate SHA-256 '
                      'hashes in progress.md, check this task, commit the reviewed changes, then use --resume.')
                notifier.send('needs-approval')
                return 3
            return checkpoint_stop(active, task, 'manual_baseline',
                                   checkpoint['instruction'] + ' Adopt only the reviewed candidate bytes and use '
                                   '--resume --approve TASK --reason REASON to verify the proposed adoption.',
                                   reviewed, candidate_hashes=candidate_hashes,
                                   artifacts={name: verification['files'][name] for name in verification['artifacts']},
                                   evidence=verification['directory'])
        # Controller, not developer, owns progress and checkbox. No hidden completion.
        if taskfile.read_text() != original: raise Stop('Task list changed unexpectedly')
        updated = re.sub(rf'^- \[ \] {task.id}\b', f'- [x] {task.id}', original, count=1, flags=re.M)
        entry = f'## {task.id} — {stamp()}\n\nDeveloper: {dev["summary"]}\n\nReviewer: {review["summary"]}\n\nIndependent checks: {count} commands passed (including any expected-negative probes); see local logs.\n\nEvidence: `{directory.relative_to(ROOT)}` (local logs)\n\n' + '\n'.join(f'- {x}' for x in dev['evidence'])
        if task_decision:
            entry += '\n\nHuman decision: ' + json.dumps(task_decision, ensure_ascii=False)
        prior_progress = progress.read_text() if progress.exists() else ''
        bookkeeping = {f'{feature_dir}/tasks.md': updated,
                       f'{feature_dir}/progress.md': prior_progress + '\n' + entry + '\n'}
        if guard(checkout, head, baselines, roots, feature) != reviewed:
            raise Stop('Reviewed diff changed before finalization.')
        message = f'{task.id}: {task.text.splitlines()[0].split(task.id, 1)[1].strip()[:100]}'
        if autonomous:
            write_state(statefile, {**active, 'phase': 'finalize', 'snapshot': reviewed})
        timing.phase('finalize')
        timing.update('active=?', timing.elapsed())
        journal = checkout.prepare(journal_path, identity, reviewed, bookkeeping, message, baselines,
                                   statistics=[run_id, task.id, attempt])
        head = checkout.finish(journal)
        stats.complete(run_id, task.id, attempt, head, timing.elapsed())
        done.add(task.id)
        statefile.unlink(missing_ok=True)
        journal_path.unlink()
        print(f'[TASK_DONE] {task.id}: {len(done)}/{len(tasks)}', flush=True)
        if len(done) < len(tasks):
            notifier.send('task-complete')
    if len(done) == len(tasks):
        print('[FEATURE_COMPLETE] All tasks marked complete; review before merging.', flush=True)
        notifier.send('feature-complete')
    return 0


if __name__ == '__main__':
    try: sys.exit(main())
    except (Stop, OSError, subprocess.CalledProcessError, sqlite3.Error, ValueError) as e:
        print(f'[STOP] {e}', file=sys.stderr, flush=True)
        sys.exit(2)
    except KeyboardInterrupt:
        print('\n[STOP] Interrupted. Inspect local changes before resuming.', file=sys.stderr); sys.exit(130)
