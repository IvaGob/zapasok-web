#!/usr/bin/env python3
"""Offline subprocess fixture for the controller integration tests."""
import json
import os
import re
import sys
from pathlib import Path

tool = Path(sys.argv[0]).name
args = sys.argv[1:]
with Path(os.environ['RALPH_TEST_TRACE']).open('a') as trace:
    trace.write(json.dumps([tool, *args]) + '\n')

if tool == 'codex':
    prompt = sys.stdin.read()
    task = re.search(r'Selected task:\n- \[ \] (T\d{3})', prompt)[1]
    role = args[args.index('--sandbox') + 1]
    changed = os.environ.get('RALPH_TEST_FILE', 'fixture-change.txt')
    if role == 'workspace-write':
        Path(changed).write_text('reviewed content\n')
    elif os.environ.get('RALPH_TEST_REVIEW_MUTATION'):
        Path('fixture-change.txt').write_text('changed after verification\n')
    status = os.environ.get('RALPH_TEST_STATUS', 'PASS') if role == 'workspace-write' else 'PASS'
    Path(args[args.index('--output-last-message') + 1]).write_text(json.dumps({
        'task_id': task, 'status': status, 'summary': 'fixture result',
        'changed_files': [changed], 'evidence': ['fixture evidence'], 'blockers': [],
    }))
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
    if os.environ.get('RALPH_TEST_FAIL_CHECK') in args:
        sys.exit(1)
else:
    sys.exit('Invalid fixture invocation')
