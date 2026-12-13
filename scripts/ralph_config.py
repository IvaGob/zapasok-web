"""Reviewed controller configuration and feature discovery."""
import json
import re
from pathlib import Path, PurePosixPath

VERSION = '2.0.0'
SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
TASK = re.compile(r'T[0-9]{3}')
FOUNDATION = '001-frontend-foundation'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def object_keys(value, required, optional=(), name='configuration'):
    require(isinstance(value, dict), f'{name} must be an object')
    missing = set(required) - value.keys()
    unknown = value.keys() - set(required) - set(optional)
    require(not missing and not unknown, f'{name}: missing {sorted(missing)}, unknown {sorted(unknown)}')


def read_json(path):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, f'{path}: duplicate key {key}')
            result[key] = value
        return result

    return json.loads(path.read_text(), object_pairs_hook=unique)


def safe_path(root, value, *, file=False):
    require(isinstance(value, str) and value and '\\' not in value and '\0' not in value,
            'Expected a relative POSIX path')
    parts = value.split('/')
    require(not any(part in ('', '.', '..') for part in parts), f'Unsafe path: {value}')
    path = root
    for part in PurePosixPath(value).parts:
        path = path / part
        require(not path.is_symlink(), f'Symlink path is unsupported: {value}')
    require(path.resolve().is_relative_to(root.resolve()), f'Path outside allowed root: {value}')
    if file:
        require(path.is_file(), f'Missing regular file: {value}')
    return path


def strings(value, name, *, nonempty=False):
    require(isinstance(value, list) and (value or not nonempty)
            and all(isinstance(x, str) and x.strip() and '\0' not in x for x in value),
            f'{name} must be a list of nonempty strings')
    return value


def number(value, name, minimum, maximum):
    require(type(value) is int and minimum <= value <= maximum,
            f'{name} must be an integer in {minimum}–{maximum}')


def task_mapping(value, task_ids, name):
    require(isinstance(value, dict), f'{name} must be an object')
    require(set(value) <= task_ids, f'{name}: unknown tasks {sorted(set(value) - task_ids)}')
    return value


def migrate_v1(legacy):
    """Return deterministic v2 global and foundation objects without writing files."""
    object_keys(legacy, ('feature', 'node', 'npm', 'max_iterations', 'codex_timeout',
                         'command_timeout', 'human_tasks', 'gate_tasks', 'targeted', 'design_tasks'),
                name='v1 configuration')
    require(legacy['feature'] == FOUNDATION, 'Unsupported v1 feature')
    number(legacy['max_iterations'], 'legacy max_iterations', 1, 30)
    order = ('T002', 'T003', 'T001', 'T025', 'T019', 'T024')
    object_keys(legacy['gate_tasks'], order, name='v1 gates')
    commands = {}
    gates = []
    covered = []
    for task in order:
        scripts = strings(legacy['gate_tasks'][task], f'Gate {task}', nonempty=True)
        ids = [f'foundation-{script}' for script in scripts]
        for key, script in zip(ids, scripts):
            commands[key] = {'argv': ['npm', 'run', script]}
        gate = {'id': task, 'enable_at_task': task, 'checks': ids}
        if task == 'T024':
            require(scripts == ['verify'], 'The foundation combined gate must use verify')
            gate['checks'] = ['project-verify']
            gate['supersedes'] = covered.copy()
            del commands[ids[0]]
        else:
            covered.extend(ids)
        gates.append(gate)
    commands.update({
        'locked-install': {'argv': ['npm', 'ci']},
        'list-dependencies': {'argv': ['npm', 'ls', '--depth=0']},
        'install-chromium': {'argv': ['npm', 'exec', '--no', '--', 'playwright', 'install', 'chromium']},
        'lint-negative': {
            'argv': ['npm', 'exec', '--no', '--', 'eslint', '--stdin', '--stdin-filename',
                     'src/probe.js', '--max-warnings', '0'],
            'stdin': 'const unused = 1;\n', 'expected_failure': 'no-unused-vars',
        },
        'format-negative': {
            'argv': ['npm', 'exec', '--no', '--', 'prettier', '--check', '--stdin-filepath', 'src/probe.js'],
            'stdin': 'const value={a:1}\n', 'expected_failure': '(stdin)',
        },
        'mocks-override-build': {
            'argv': ['npm', 'run', 'build', '--', '--mode', 'development'],
            'env': {'NODE_ENV': 'development', 'VITE_USE_MOCKS': 'true'},
            'absent': ['dist/mockServiceWorker.js'],
        },
        'runner-probe': {'argv': ['npm', 'run', 'test:e2e', '--', 'tests/e2e/runner.spec.js'],
                         'required_files': ['tests/e2e/runner.spec.js']},
        'visual-candidates': {
            'argv': ['npm', 'run', 'test:visual:candidates'],
            'png_artifacts': ['.visual-candidates/shell-desktop.png', '.visual-candidates/shell-mobile.png'],
        },
        'smoke-dev': {'smoke': {'script': 'dev', 'port': 5173}},
        'smoke-preview': {'smoke': {'script': 'preview', 'port': 4173}},
    })
    task_checks = {
        'T001': ['locked-install', 'list-dependencies'],
        'T002': ['lint-negative', 'format-negative'],
        'T013': ['mocks-override-build'],
        'T017': ['visual-candidates'],
        'T020': ['locked-install', 'list-dependencies'],
        'T021': ['locked-install', 'list-dependencies'],
        'T025': ['install-chromium', 'runner-probe'],
    }
    require(isinstance(legacy['targeted'], dict), 'v1 targeted must be an object')
    for task, targets in legacy['targeted'].items():
        checks = task_checks.setdefault(task, [])
        for index, target in enumerate(strings(targets, f'Targets for {task}')):
            key = f'{task}-target-{index + 1}'
            require(re.fullmatch(r'[A-Za-z0-9_-]+\.spec\.js', target), f'Invalid legacy test target: {target}')
            path = f'tests/e2e/{target}'
            commands[key] = {'argv': ['npm', 'run', 'test:e2e', '--', path], 'required_files': [path]}
            checks.append(key)
    global_config = {
        'schema_version': 2,
        'toolchain': {'node': legacy['node'], 'npm': legacy['npm']},
        'execution': {
            'codex_timeout_seconds': legacy['codex_timeout'],
            'command_timeout_seconds': legacy['command_timeout'],
            'default_iterations': 1, 'max_iterations': 30, 'default_max_retries': 1,
            'backoff_initial_seconds': 2, 'backoff_cap_seconds': 30,
        },
        'verification': {
            'mandatory': ['project-verify'],
            'commands': {'project-verify': {
                'argv': ['npm', 'run', 'verify'],
                'npm_chain': ['lint', 'format:check', 'test:unit', 'build', 'test:e2e', 'test:visual'],
            }},
            'bootstrap_features': [FOUNDATION],
            'baseline_roots': ['tests/visual/baselines'],
        },
        'notifications': {'audio': True, 'desktop': False},
    }
    profile = {
        'schema_version': 2,
        'verification': {'profile': 'bootstrap', 'commands': commands, 'bootstrap_gates': gates,
                         'task_checks': task_checks,
                         'after_gates': {task: ['smoke-dev', 'smoke-preview'] for task in ('T001', 'T020')}},
        'images': {'tasks': {task: ['docs/design/screens/00_styli_ta_komponenty 1.png']
                             for task in strings(legacy['design_tasks'], 'v1 design tasks')}},
        'checkpoints': {
            task: {'mode': 'manual_baseline',
                   'instruction': f'Human must adopt {task} baselines, record evidence and commit manually.',
                   'baseline_paths': ['tests/visual/baselines/shell-desktop.png',
                                      'tests/visual/baselines/shell-mobile.png']}
            for task in strings(legacy['human_tasks'], 'v1 human tasks')
        },
    }
    return global_config, profile


def versioned(value, required, optional, name):
    object_keys(value, ('schema_version', *required), optional, name)
    require(type(value['schema_version']) is int and value['schema_version'] == 2,
            f'{name}: unsupported schema_version')


def validate_global(root, cfg):
    versioned(cfg, ('toolchain', 'execution', 'verification'), ('notifications',), 'global configuration')
    object_keys(cfg['toolchain'], ('node', 'npm'), name='toolchain')
    for tool, version in cfg['toolchain'].items():
        require(isinstance(version, str) and re.fullmatch(r'v?\d+\.\d+\.\d+', version),
                f'Invalid toolchain version for {tool}')
    execution = cfg['execution']
    object_keys(execution, ('codex_timeout_seconds', 'command_timeout_seconds'), (
        'default_iterations', 'max_iterations', 'default_max_retries',
        'backoff_initial_seconds', 'backoff_cap_seconds'), 'execution')
    for key, value in execution.items():
        if key == 'default_max_retries':
            number(value, key, 0, 3)
        elif key in ('default_iterations', 'max_iterations'):
            number(value, key, 1, 30)
        else:
            number(value, key, 1, 86400)
    require(execution.get('default_iterations', 1) <= execution.get('max_iterations', 30),
            'Default iterations exceed maximum')
    require(execution.get('backoff_initial_seconds', 2) <= execution.get('backoff_cap_seconds', 30),
            'Initial backoff exceeds cap')
    verification = cfg['verification']
    object_keys(verification, ('mandatory', 'commands', 'baseline_roots'), ('bootstrap_features',), 'verification')
    roots = strings(verification['baseline_roots'], 'baseline roots', nonempty=True)
    require('tests/visual/baselines' in roots, 'The approved baseline root must remain protected')
    for path in roots:
        safe_path(root, path)
        require(path.startswith('tests/visual/'), f'Invalid baseline root: {path}')
    for slug in strings(verification.get('bootstrap_features', []), 'bootstrap features'):
        require(SLUG.fullmatch(slug), f'Invalid bootstrap feature: {slug}')
    validate_commands(root, verification['commands'])
    check_refs(verification['mandatory'], verification['commands'], 'mandatory checks', nonempty=True)
    notifications = cfg.get('notifications', {})
    object_keys(notifications, (), ('audio', 'desktop'), 'notifications')
    require(all(type(value) is bool for value in notifications.values()), 'Notification settings must be booleans')


def validate_commands(root, commands):
    require(isinstance(commands, dict), 'Verification commands must be an object')
    for name, command in commands.items():
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_:-]*', name), f'Invalid command ID: {name}')
        require(isinstance(command, dict), f'{name} must be an object')
        if 'smoke' in command:
            object_keys(command, ('smoke',), name=name)
            smoke = command['smoke']
            object_keys(smoke, ('script', 'port'), name=name)
            require(smoke['script'] in ('dev', 'preview'), f'{name}: invalid smoke script')
            number(smoke['port'], 'smoke port', 1024, 65535)
            continue
        object_keys(command, ('argv',),
                    ('stdin', 'env', 'expected_failure', 'required_files', 'absent', 'png_artifacts', 'npm_chain'), name)
        argv = strings(command['argv'], name, nonempty=True)
        require(argv[0] not in {'sh', 'bash', 'dash', 'zsh', 'fish', 'ksh', 'env'}
                and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.+-]*', argv[0]), f'{name}: invalid executable')
        require('stdin' not in command or isinstance(command['stdin'], str), f'{name}: stdin must be a string')
        if 'expected_failure' in command:
            strings([command['expected_failure']], f'{name} expected failure diagnostic')
        if 'npm_chain' in command:
            require(len(argv) == 3 and argv[:2] == ['npm', 'run'], f'{name}: npm_chain requires npm run SCRIPT')
            for script in strings(command['npm_chain'], 'npm chain', nonempty=True):
                require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_:-]*', script), f'Invalid npm script: {script}')
        env = command.get('env', {})
        object_keys(env, (), ('NODE_ENV', 'VITE_USE_MOCKS', 'VITE_MOCK_ROLE'), f'{name} environment')
        strings(list(env.values()), f'{name} environment values')
        for field in ('required_files', 'absent', 'png_artifacts'):
            for path in strings(command.get(field, []), field):
                safe_path(root, path)
                if field == 'png_artifacts':
                    require(path.startswith('.visual-candidates/') and path.endswith('.png'),
                            f'{name}: candidate outside .visual-candidates or not PNG')


def check_refs(value, commands, name, *, nonempty=False):
    refs = strings(value, name, nonempty=nonempty)
    require(len(set(refs)) == len(refs), f'{name}: duplicate checks')
    require(set(refs) <= commands.keys(), f'{name}: unknown checks {sorted(set(refs) - commands.keys())}')


def image_path(root, value):
    require(value.startswith('docs/design/screens/'), f'Image outside design screens: {value}')
    path = safe_path(root, value, file=True)
    require(path.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp', '.gif'),
            f'Unsupported image type: {value}')
    with path.open('rb') as stream:
        header = stream.read(12)
    matches = {
        '.png': header.startswith(b'\x89PNG\r\n\x1a\n'),
        '.jpg': header.startswith(b'\xff\xd8\xff'),
        '.jpeg': header.startswith(b'\xff\xd8\xff'),
        '.webp': header.startswith(b'RIFF') and header[8:12] == b'WEBP',
        '.gif': header.startswith((b'GIF87a', b'GIF89a')),
    }
    require(matches[path.suffix.lower()], f'Invalid image signature: {value}')
    return path


def task_images(profile, task):
    images = profile.get('images', {})
    selected = images.get('tasks', {}).get(task)
    if selected == []:
        return ()
    return tuple(dict.fromkeys([*images.get('default', []), *(selected or [])]))


def validate_profile(root, slug, cfg, tasks, global_cfg):
    versioned(cfg, (), ('branches', 'verification', 'images', 'checkpoints'), f'profile {slug}')
    for branch in strings(cfg.get('branches', []), 'branch aliases'):
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9/_-]*(?:\.[A-Za-z0-9/_-]+)*', branch)
                and all(part and not part.endswith('.lock') for part in branch.split('/')),
                f'Invalid branch alias: {branch}')
    task_ids = {task.id for task in tasks}
    verify = cfg.get('verification', {})
    object_keys(verify, (), ('profile', 'commands', 'bootstrap_gates', 'task_checks', 'after_gates',
                             'routine_checks', 'final_task'), 'feature verification')
    mode = verify.get('profile', 'mandatory')
    require(mode in ('mandatory', 'staged') or (mode == 'bootstrap'
            and slug in global_cfg['verification'].get('bootstrap_features', [])),
            f'{slug}: unapproved verification profile {mode}')
    local = verify.get('commands', {})
    validate_commands(root, local)
    shared = global_cfg['verification']['commands']
    require(not shared.keys() & local.keys(), f'{slug}: feature commands shadow global commands')
    commands = shared | local
    if mode == 'staged':
        require(tasks and verify.get('final_task') == tasks[-1].id,
                'Staged verification must designate the last task as final_task')
        check_refs(verify.get('routine_checks'), commands, 'routine checks', nonempty=True)
        routine = [commands[key] for key in verify['routine_checks']]
        for script in ('lint', 'format:check'):
            require({'argv': ['npm', 'run', script]} in routine,
                    f'Staged verification requires the default npm {script} command')
    else:
        require(not {'routine_checks', 'final_task'} & verify.keys(),
                'Routine checks and final_task require staged verification')
    gates = verify.get('bootstrap_gates', [])
    require(isinstance(gates, list) and (bool(gates) == (mode == 'bootstrap')), 'Invalid bootstrap gates for profile')
    seen = set()
    earlier_checks = {}
    for gate in gates:
        object_keys(gate, ('id', 'enable_at_task', 'checks'), ('supersedes',), name='bootstrap gate')
        require(isinstance(gate['id'], str) and gate['id'].strip() and gate['id'] not in seen, 'Invalid or duplicate gate ID')
        seen.add(gate['id'])
        task_id = gate['enable_at_task']
        require(isinstance(task_id, str) and task_id in task_ids, f'Unknown activation task: {task_id}')
        check_refs(gate['checks'], commands, gate['id'], nonempty=True)
        supersedes = gate.get('supersedes', [])
        check_refs(supersedes, earlier_checks, 'superseded checks')
        if supersedes:
            combined = commands[gate['checks'][0]]
            chain = combined.get('npm_chain', [])
            require(len(gate['checks']) == 1 and all(
                commands[check] == {'argv': ['npm', 'run', script]}
                for check, script in zip(supersedes, chain)
            ) and len(supersedes) == len(chain), f'{gate["id"]}: combined gate cannot cover those checks')
        earlier_checks.update({key: commands[key] for key in gate['checks']})
    for field in ('task_checks', 'after_gates'):
        for task_id, checks in task_mapping(verify.get(field, {}), task_ids, field).items():
            check_refs(checks, commands, task_id, nonempty=True)
    images = cfg.get('images', {})
    object_keys(images, (), ('default', 'tasks'), 'images')
    for paths in [images.get('default', []), *task_mapping(images.get('tasks', {}), task_ids, 'task images').values()]:
        for value in strings(paths, 'image paths'):
            image_path(root, value)
    for task_id, checkpoint in task_mapping(cfg.get('checkpoints', {}), task_ids, 'checkpoints').items():
        object_keys(checkpoint, ('mode', 'instruction'),
                    ('baseline_paths', 'candidates', 'approval_evidence', 'candidate_checks'), f'checkpoint {task_id}')
        require(checkpoint['mode'] in ('controller', 'manual_baseline'), f'Invalid checkpoint mode for {task_id}')
        strings([checkpoint['instruction']], f'Instruction for {task_id}')
        manual = checkpoint['mode'] == 'manual_baseline'
        paths = strings(checkpoint.get('baseline_paths', []), 'checkpoint baseline paths', nonempty=manual)
        require(manual or not paths, f'Unexpected baseline paths for {task_id}')
        for path in paths:
            safe_path(root, path)
            require(any(path.startswith(f'{base}/') for base in global_cfg['verification']['baseline_roots']),
                    f'Baseline path outside configured roots: {path}')
        evidence = checkpoint.get('approval_evidence')
        candidates = checkpoint.get('candidates')
        if 'candidate_checks' in checkpoint:
            require(manual and candidates is not None, f'Unexpected candidate checks for {task_id}')
            check_refs(checkpoint['candidate_checks'], commands, f'Candidate checks for {task_id}', nonempty=True)
        if candidates is not None or evidence is not None:
            require(manual and isinstance(candidates, dict) and candidates.keys() == set(paths),
                    f'Candidates must map every baseline path for {task_id}')
            strings(evidence, f'Approval evidence for {task_id}', nonempty=True)
            for name in strings(list(candidates.values()), f'Candidate paths for {task_id}', nonempty=True):
                require(name.startswith('.sdd/artifacts/'), f'Candidate outside .sdd/artifacts: {name}')
                safe_path(root, name)
        elif manual:
            require(slug == FOUNDATION and task_id == 'T018',
                    f'Manual checkpoint {task_id} requires candidates and approval_evidence')
    missing = {task.id for task in tasks if task.human} - cfg.get('checkpoints', {}).keys()
    require(not missing, f'{slug}: configure checkpoints for {sorted(missing)}')


def load(root, parse_tasks):
    raw = read_json(safe_path(root, '.sdd/config.json', file=True))
    require(isinstance(raw, dict), 'Global configuration must be an object')
    specs = safe_path(root, 'specs')
    profiles = sorted(specs.glob('*/ralph.json'))
    legacy = 'schema_version' not in raw
    if legacy:
        require(not profiles, 'Mixed v1/v2 configuration. Finish or revert the configuration cutover.')
        cfg, profile = migrate_v1(raw)
        entries = {raw['feature']: profile}
    else:
        cfg = raw
        entries = {}
        for path in profiles:
            slug = path.parent.name
            require(SLUG.fullmatch(slug), f'Invalid configured feature slug: {slug}')
            entries[slug] = read_json(safe_path(root, f'specs/{slug}/ralph.json', file=True))
    validate_global(root, cfg)
    tasks = {}
    owners = {}
    for slug, profile in entries.items():
        directory = f'specs/{slug}'
        taskfile = safe_path(root, f'{directory}/tasks.md', file=True)
        safe_path(root, f'{directory}/progress.md')
        tasks[slug] = parse_tasks(taskfile.read_text())
        validate_profile(root, slug, profile, tasks[slug], cfg)
        for branch in {slug, *profile.get('branches', [])}:
            require(branch not in owners, f'Ambiguous branch {branch}: {owners.get(branch)}, {slug}')
            owners[branch] = slug
    return cfg, entries, tasks, owners, raw if legacy else None


def select(entries, tasks, owners, explicit, branch, read_only=False):
    if explicit is not None:
        require(SLUG.fullmatch(explicit) and explicit in entries, f'Unknown or invalid feature: {explicit}')
        return explicit
    if branch in owners:
        return owners[branch]
    unfinished = sorted(slug for slug, queue in tasks.items() if any(not task.done for task in queue))
    if len(unfinished) == 1:
        return unfinished[0]
    if read_only and len(entries) == 1:
        return next(iter(entries))
    candidates = ', '.join(unfinished or sorted(entries)) or 'none'
    require(not unfinished, f'Ambiguous feature selection. Use --feature. Candidates: {candidates}')
    raise ValueError(f'No unfinished configured feature selected. Use --feature. Candidates: {candidates}')
