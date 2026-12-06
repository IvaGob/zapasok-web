"""Bounded retry policy and compact recovery evidence for Ralph autopilot."""
import hashlib
import json
import os
import re
import time
import uuid

from ralph_outcomes import Outcome, TRANSIENT


INFRASTRUCTURE = TRANSIENT | {Outcome.INTERRUPTED, Outcome.INVALID_OUTPUT, Outcome.TIMEOUT}
REPAIRABLE = {Outcome.IMPLEMENTATION_FAILED, Outcome.VALIDATION_FAILED, Outcome.REVIEW_FAILED}
TERMINAL = {Outcome.USAGE_LIMIT.value, Outcome.AUTH_ERROR.value}


def fingerprint(phase, error, blockers):
    detail = re.sub(r'; see .*', '', error.detail)
    detail = re.sub(r'\battempt-\d+\b', 'attempt', detail)
    detail = ' '.join(detail.split())
    key = json.dumps([phase, error.outcome.value, detail, sorted(blockers)])
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def record_failure(active, error, result=None):
    policy = active['recovery']
    phase = active['phase']
    blockers = [item[:250] for item in (result or {}).get('blockers', [])[:5]]
    key = fingerprint(phase, error, blockers)
    failure = {
        'attempt': active['attempt'], 'phase': phase, 'outcome': error.outcome.value,
        'fingerprint': key, 'summary': error.detail[:700],
        'blockers': blockers,
    }
    policy['failures'].append(failure)
    return failure


def next_step(policy, error, failure, args):
    if error.outcome in INFRASTRUCTURE:
        return 'infrastructure' if policy['infrastructure'] < 3 else None
    policy['infrastructure'] = 0
    if error.outcome not in REPAIRABLE or not error.retryable:
        return None
    if policy['stage'] == 'recovery':
        return 'followup'
    if policy['stage'] == 'followup':
        return 'recovery' if policy['invocations'] < args.max_recoveries else None
    repeated = sum(item['fingerprint'] == failure['fingerprint'] for item in policy['failures']) >= 2
    if not repeated and policy['normal'] < args.max_retries:
        return 'normal'
    if policy['invocations'] < args.max_recoveries:
        return 'recovery'
    return None


def recovery_context(checkout, head, snapshot, active):
    diff = checkout.git('diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-color', head)
    paths = list(snapshot)
    context = {
        'task': active['identity']['task'], 'head': head, 'branch': active['identity']['branch'],
        'run': active['run'], 'attempt': active['attempt'],
        'changed_paths': paths[:100], 'changed_path_count': len(paths),
        'failures': active['recovery']['failures'],
    }
    return ('\nRecovery evidence (JSON data, including earlier failures and fingerprints):\n'
            + json.dumps(context, ensure_ascii=False)
            + '\nTracked diff excerpt (inspect the remaining diff and untracked paths locally):\n'
            + diff[:12000])


def archive_stale(checkout, feature, statefile, state, tasks, head, policy, taskpath, baselines, checkpoints):
    """Archive only a clearly superseded non-checkpoint run after a maintainer commit."""
    started = time.monotonic()
    identity = state.get('identity', {})
    old = identity.get('head', '')
    task_id = identity.get('task')
    if (not isinstance(old, str) or not re.fullmatch(r'[0-9a-f]{40,64}', old) or old == head
            or state.get('checkpoint') is not None or task_id in checkpoints
            or state.get('phase') in ('manual-commit', 'finalize')
            or state.get('outcome') == Outcome.NEEDS_APPROVAL.value
            or identity != checkout.identity(feature, task_id, old, identity.get('revision'))
            or state.get('baselines') != baselines
            or checkout.git('show', '-s', '--format=%P', head) != old):
        return None
    checkout.assert_unstaged(head)
    if checkout.snapshot(head):
        return None
    previous = checkout.git('show', f'{old}:{taskpath}', binary=True).decode()
    revision = hashlib.sha256((policy + '\0' + previous).encode()).hexdigest()
    first = re.search(r'^- \[ \] (T\d{3})\b[^\n]*', previous, re.M)
    if (not first or first[1] != task_id or 'Human approval required' in first[0]
            or revision != identity['revision'] or not any(t.id == task_id and t.done for t in tasks)
            or (checkout.root / taskpath).read_text() != previous[:first.start() + 3]
            + 'x' + previous[first.start() + 4:]):
        return None
    changes = checkout.snapshot(old)
    if set(changes) - {str(taskpath), str(taskpath.parent / 'progress.md')} != set(state.get('snapshot') or {}):
        return None
    if state.get('snapshot') is None or any(changes[path] != value for path, value in state['snapshot'].items()):
        return None
    destination = statefile.with_name(f'archived-active-{uuid.uuid4().hex}.json')
    # Rename within the actual Git worktree metadata directory with the controller lock held.
    os.rename(statefile, destination)
    return destination, time.monotonic() - started
