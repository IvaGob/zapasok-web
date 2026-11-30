"""Resolve verification phases from reviewed configuration."""
import re
import socket
from pathlib import Path

from ralph_config import read_json, safe_path
from ralph_state import Stop, digest


def plan(global_cfg, profile, task, done):
    global_policy = global_cfg['verification']
    feature = profile.get('verification', {})
    commands = global_policy['commands'] | feature.get('commands', {})
    pending = []
    active = []
    if feature.get('profile', 'mandatory') == 'mandatory':
        active = global_policy['mandatory']
    else:
        superseded = set()
        for gate in feature['bootstrap_gates']:
            if gate['enable_at_task'] in done or gate['enable_at_task'] == task:
                active.extend(gate['checks'])
                superseded.update(gate.get('supersedes', []))
            else:
                pending.append(f'[PENDING] {gate["enable_at_task"]}: {", ".join(gate["checks"])}')
        active = [check for check in active if check not in superseded]
    ids = (feature.get('task_checks', {}).get(task, []) + active
           + feature.get('after_gates', {}).get(task, []))
    checks = []
    for key in ids:
        check = commands[key]
        if check not in checks:
            checks.append(check)
    return checks, pending


def npm_script(root, name, chain=None):
    package = read_json(safe_path(root, 'package.json', file=True))
    scripts = package.get('scripts') if isinstance(package, dict) else None
    if not isinstance(scripts, dict) or not isinstance(scripts.get(name), str) or not scripts[name].strip():
        raise Stop(f'Missing required npm script: {name}')
    if chain:
        expected = ' && '.join(f'npm run {script}' for script in chain)
        if ' '.join(scripts[name].split()) != expected:
            raise Stop(f'Combined script {name} must run the configured fail-fast gate chain.')
        for script in chain:
            if not isinstance(scripts.get(script), str) or not scripts[script].strip():
                raise Stop(f'Missing required npm script in {name}: {script}')


def check_test_results(log, scripts, failure):
    patterns = {
        'test:unit': r'^\s*Tests\s+[1-9]\d* passed\b',
        'test:e2e': r'^\s*[1-9]\d* passed\s+\(',
        'test:visual': r'^\s*[1-9]\d* passed\s+\(',
    }
    if not any(script in patterns for script in scripts):
        return
    output = re.sub(r'\x1b\[[0-9;]*m', '', log.read_text(errors='replace'))
    sections = re.split(r'^> \S+@\S+ (\S+)[ \t]*$', output, flags=re.MULTILINE)
    for script in scripts:
        if script not in patterns:
            continue
        results = [body for name, body in zip(sections[1::2], sections[2::2]) if name == script]
        if (len(results) != 1 or not re.search(patterns[script], results[0], re.MULTILINE)
                or re.search(r'^\s*(?:Tests\s+)?(?:\d+ passed\s*\|\s*)?\d+ (?:skipped|todo|did not run)\b',
                             results[0], re.MULTILINE)):
            raise failure(f'Required tests must run and pass: {script}; see {log}')


def verify(root, task, done, directory, global_cfg, profile, env, run, smoke, archive, failure, *, candidate_checks=None):
    if candidate_checks:
        commands = global_cfg['verification']['commands'] | profile.get('verification', {}).get('commands', {})
        checks, pending = [commands[key] for key in dict.fromkeys(candidate_checks)], []
    else:
        checks, pending = plan(global_cfg, profile, task, done)
    if pending:
        (directory / 'pending-gates.txt').write_text('\n'.join(pending) + '\n')
        for line in pending:
            print(line, flush=True)
    timeout = global_cfg['execution']['command_timeout_seconds']
    for number, check in enumerate(checks, 1):
        if 'smoke' in check:
            script, port = check['smoke']['script'], check['smoke']['port']
            npm_script(root, script)
            with socket.socket() as sock:
                sock.settimeout(1)
                if sock.connect_ex(('127.0.0.1', port)) == 0:
                    raise Stop(f'Port {port} already occupied')
            smoke(script, port, directory, env)
            continue
        argv = check['argv']
        if len(argv) >= 3 and argv[:2] == ['npm', 'run']:
            npm_script(root, argv[2], check.get('npm_chain'))
        for name in check.get('required_files', []):
            safe_path(root, name, file=True)
        label = f'{number:02d}'
        log = directory / f'check-{label}.log'
        diagnostic = check.get('expected_failure')
        try:
            run(argv, log, timeout, {**env, **check.get('env', {})}, check.get('stdin'),
                1 if diagnostic else 0)
            if diagnostic and diagnostic not in log.read_text(errors='replace'):
                raise failure(f'Expected failure diagnostic missing; see {log}')
            if not diagnostic and argv[:2] == ['npm', 'run']:
                check_test_results(log, check.get('npm_chain', argv[2:3]), failure)
        finally:
            archive(directory / f'reports-{label}')
        for name in check.get('absent', []):
            if safe_path(root, name).exists():
                raise failure(f'Unexpected artifact: {name}')
        for name in check.get('png_artifacts', []):
            artifact = safe_path(root, name, file=True)
            data = artifact.read_bytes()
            if not data.startswith(b'\x89PNG\r\n\x1a\n'):
                raise failure(f'Invalid PNG artifact: {name}')
            (directory / Path(name).name).write_bytes(data)
            with (directory / 'candidate-hashes.txt').open('a') as hashes:
                hashes.write(f'{digest(data)}  {name}\n')
    return len(checks)
