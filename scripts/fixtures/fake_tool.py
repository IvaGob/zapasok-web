#!/usr/bin/env python3
"""Offline subprocess fixture for the controller integration tests."""
import json
import os
import re
import sys
import time
from pathlib import Path

tool = Path(sys.argv[0]).name
args = sys.argv[1:]
with Path(os.environ['RALPH_TEST_TRACE']).open('a') as trace:
    trace.write(json.dumps([tool, *args]) + '\n')

if tool == 'codex':
    prompt = sys.stdin.read()
    task = re.search(r'Selected task:\n- \[ \] (T\d{3})', prompt)[1]
    role = args[args.index('--sandbox') + 1]
    result = Path(args[args.index('--output-last-message') + 1])
    attempt = int(result.parent.name.split('-')[-1])
    scripted = json.loads(os.environ.get('RALPH_TEST_SCRIPT', '{}')).get(f'{attempt}/{result.stem}', {})
    changed = scripted.get('file', os.environ.get('RALPH_TEST_FILE', 'fixture-change.txt'))
    if role == 'workspace-write':
        Path(changed).write_text('reviewed content\n')
    elif os.environ.get('RALPH_TEST_REVIEW_MUTATION'):
        Path('fixture-change.txt').write_text('changed after verification\n')
    if scripted.get('mutate_artifact'):
        with Path(scripted['mutate_artifact']).open('ab') as artifact:
            artifact.write(b'changed')
    diagnostic = scripted.get('diagnostic', os.environ.get('RALPH_TEST_DIAGNOSTIC'))
    if diagnostic:
        print(diagnostic)
        sys.exit(1)
    if role == 'workspace-write' and os.environ.get('RALPH_TEST_WAIT'):
        Path(os.environ['RALPH_TEST_WAIT']).touch()
        time.sleep(45)
    usage = os.environ.get('RALPH_TEST_USAGE')
    if usage and role == 'workspace-write':
        print(json.dumps({'type': 'turn.completed', 'usage': json.loads(usage)}))
    status = os.environ.get('RALPH_TEST_STATUS', 'PASS') if role == 'workspace-write' else os.environ.get('RALPH_TEST_REVIEW_STATUS', 'PASS')
    if scripted.get('malformed'):
        result.write_text('{')
        sys.exit(0)
    if scripted.get('prompt_file'):
        Path(scripted['prompt_file']).write_text(prompt)
    raw = json.dumps({
        'task_id': scripted.get('task_id', task), 'status': scripted.get('status', status), 'summary': scripted.get('summary', 'fixture result'),
        'changed_files': [changed], 'evidence': ['fixture evidence'], 'blockers': scripted.get('blockers', []),
    })
    result.write_text(f'```json\n{raw}\n```' if scripted.get('fenced') else raw)
elif tool in ('notify-send', 'paplay', 'aplay'):
    sys.exit(1)
elif args == ['--version']:
    print({'node': 'v24.15.0', 'npm': '11.12.1'}[tool])
elif tool == 'npm':
    if '--stdin' in args:
        sys.stdin.read()
        print('fixture no-unused-vars')
        sys.exit(1)
    if '--check' in args:
        sys.stdin.read()
        print('(stdin)')
        sys.exit(1)
    marker = os.environ.get('RALPH_TEST_VERIFY_TRANSIENT')
    if args == ['run', 'verify'] and marker and not Path(marker).exists():
        Path(marker).touch()
        print('Error: ENOSPC: System limit for number of file watchers reached')
        sys.exit(1)
    if os.environ.get('RALPH_TEST_WRITE_CANDIDATE') and args == ['run', 'test:e2e']:
        Path(os.environ['RALPH_TEST_WRITE_CANDIDATE']).write_bytes(b'\x89PNG\r\n\x1a\n')
    if os.environ.get('RALPH_TEST_FAIL_CHECK') in args:
        sys.exit(1)
    if args[:1] == ['run']:
        scripts = ['test:unit', 'test:e2e', 'test:visual'] if args[1] == 'verify' else args[1:2]
        for script in scripts:
            print(f'> fixture@0.0.0 {script}')
            if os.environ.get('RALPH_TEST_NO_TESTS') == script:
                continue
            if script == 'test:unit':
                print('      Tests  1 passed (1)')
            elif script in ('test:e2e', 'test:visual'):
                print('  1 passed (1s)')
            if os.environ.get('RALPH_TEST_SKIPPED_TESTS') == script:
                print('  1 skipped')
else:
    sys.exit('Invalid fixture invocation')
