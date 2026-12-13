import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
FOUNDATION = '001-frontend-foundation'


class RepositoryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.repo = base / 'repo'
        self.repo.mkdir()
        self.trace = base / 'trace.jsonl'
        self.env = {
            'PATH': f'{base / "bin"}:{os.environ["PATH"]}',
            'HOME': str(base),
            'GIT_CONFIG_NOSYSTEM': '1',
            'GIT_CONFIG_GLOBAL': os.devnull,
            'RALPH_TEST_TRACE': str(self.trace),
            'PYTHONDONTWRITEBYTECODE': '1',
        }
        (base / 'bin').mkdir()
        for name in ('node', 'npm', 'codex'):
            binary = base / 'bin' / name
            shutil.copyfile(SOURCE / 'fixtures/fake_tool.py', binary)
            binary.chmod(0o755)
        for source in SOURCE.glob('*.py'):
            if not source.name.startswith('test_'):
                self.write(f'scripts/{source.name}', source.read_text())
        self.write('.gitignore', '.sdd/logs/\n.sdd/artifacts/\nnode_modules/\ndist/\n'
                   'test-results/\nplaywright-report/\n.visual-candidates/\n')
        self.write('.sdd/config.json', (SOURCE / 'fixtures/ralph-v1.json').read_text())
        gates = ['lint', 'format:check', 'test:unit', 'build', 'test:e2e', 'test:visual']
        scripts = dict.fromkeys([*gates, 'dev', 'preview', 'test:visual:candidates'], 'fixture')
        scripts['verify'] = ' && '.join(f'npm run {script}' for script in gates)
        self.write('package.json', json.dumps({'scripts': scripts}))
        for role in ('implement', 'review', 'recovery'):
            self.write(f'.sdd/prompts/{role}.md', f'{role} fixture\n')
        self.git('init', '-q', '-b', 'fixture')
        self.git('config', 'user.name', 'Ralph Fixture')
        self.git('config', 'user.email', 'ralph@example.invalid')

    def write(self, path, content):
        path = self.repo / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)

    def image(self, name):
        relative = f'docs/design/screens/{name}'
        self.write(relative, '')
        png = ('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2uoAAAAASUVORK5CYII=')
        (self.repo / relative).write_bytes(base64.b64decode(png))
        return relative

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.repo, env=self.env, text=True).strip()

    def commit_fixture(self):
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')

    def cli(self, *args, code=0, silent=True):
        flags = ['--silent'] if silent else []
        proc = subprocess.run([sys.executable, '-B', 'scripts/loop.py', *flags, *args],
                              cwd=self.repo, env=self.env, capture_output=True, text=True, timeout=15)
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        return proc.stdout + proc.stderr

    def calls(self):
        return [json.loads(line) for line in self.trace.read_text().splitlines()] if self.trace.exists() else []

    def tasks(self, feature=FOUNDATION, text='- [ ] T002 Check lint\n  - Prerequisites — approved.\n'):
        self.write(f'specs/{feature}/tasks.md', text)


class LegacyRepository(RepositoryTest):
    def setUp(self):
        super().setUp()
        # Use the full historical ID list with only T002 eligible to run.
        ids = {f'T{i:03}' for i in range(1, 27)}
        self.image('00_styli_ta_komponenty 1.png')
        self.tasks(text=''.join(f'- [ ] {task} Fixture\n  - Prerequisites — approved.\n'
                                for task in ['T002', *sorted(ids - {'T002'})]))
        self.commit_fixture()

class LegacyRegression(LegacyRepository):
    def test_read_only_status_and_dry_run(self):
        head = self.git('rev-parse', 'HEAD')
        self.assertIn(f'{FOUNDATION}: 0/', self.cli('--status'))
        self.assertIn('Next: - [ ] T002', self.cli('--dry-run'))
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertEqual(self.git('status', '--porcelain'), '')

    def test_developer_checks_review_commit_order(self):
        head = self.git('rev-parse', 'HEAD')
        self.cli('--max-retries', '0')
        calls = self.calls()
        self.assertEqual([call[0] for call in calls], ['node', 'npm', 'codex', 'npm', 'npm', 'npm', 'npm', 'codex'])
        self.assertIn('workspace-write', calls[2])
        self.assertIn('read-only', calls[-1])
        self.assertEqual(calls[5:7], [['npm', 'run', 'lint'], ['npm', 'run', 'format:check']])
        self.assertEqual(self.git('rev-parse', 'HEAD^'), head)
        self.assertIn('- [x] T002', (self.repo / f'specs/{FOUNDATION}/tasks.md').read_text())
        self.assertEqual(self.git('status', '--porcelain'), '')

    def test_failed_check_prevents_review_and_commit(self):
        head = self.git('rev-parse', 'HEAD')
        self.env['RALPH_TEST_FAIL_CHECK'] = 'lint'
        self.cli('--max-retries', '0', code=2)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 1)
        self.assertTrue((self.repo / 'fixture-change.txt').exists())


class ProfileRepository(RepositoryTest):
    def setUp(self):
        super().setUp()
        from ralph_config import migrate_v1

        legacy = json.loads((self.repo / '.sdd/config.json').read_text())
        self.config, self.foundation = migrate_v1(legacy)
        self.write_json('.sdd/config.json', self.config)

    def write_json(self, path, value):
        self.write(path, json.dumps(value, indent=2) + '\n')

    def feature(self, slug, profile=None, *, done=False):
        self.write_json(f'specs/{slug}/ralph.json', {'schema_version': 2, **(profile or {})})
        checkbox = 'x' if done else ' '
        self.tasks(slug, f'- [{checkbox}] T001 Fixture\n  - Prerequisites — approved.\n')


class ConfigurationTest(ProfileRepository):
    def test_version_features_doctor_read_only(self):
        self.feature('alpha')
        self.feature('beta', done=True)
        self.commit_fixture()
        self.assertIn('Ralph Loop 2.', self.cli('--version'))
        self.assertIn('alpha: 0/1 complete\nbeta: 1/1 complete', self.cli('--features'))
        self.assertIn('Configuration: v2', self.cli('--doctor'))
        self.assertEqual(self.calls(), [])
        self.assertFalse((self.repo / '.sdd/logs').exists())
        self.assertEqual(self.git('status', '--porcelain'), '')

    def test_selection_precedence(self):
        self.feature('alpha', done=True)
        self.feature('beta')
        self.commit_fixture()
        self.assertIn('beta: 0/1', self.cli('--status'))
        self.git('branch', '-m', 'alpha')
        self.assertIn('alpha: 1/1', self.cli('--status'))
        self.assertIn('beta: 0/1', self.cli('--feature', 'beta', '--status'))

    def test_ambiguous_and_duplicate_aliases(self):
        self.feature('alpha', {'branches': ['alternate']})
        self.feature('beta')
        self.commit_fixture()
        self.assertIn('Candidates: alpha, beta', self.cli('--status', code=2))
        self.assertIn('Candidates: alpha, beta', self.cli(code=2))
        self.assertFalse((self.repo / '.sdd/logs').exists())
        self.assertFalse((self.repo / '.git/ralph').exists())
        self.feature('beta', {'branches': ['alternate']})
        self.assertIn('Ambiguous branch alternate', self.cli('--features', code=2))
        self.assertEqual(self.calls(), [])

    def test_rejects_unsafe_paths_and_unknown_configuration(self):
        self.feature('alpha', {'images': {'default': ['docs/design/screens/../secret.png']}})
        self.assertIn('Unsafe path', self.cli('--features', code=2))
        self.feature('alpha', {'unexpected': True})
        self.assertIn("unknown ['unexpected']", self.cli('--features', code=2))
        self.write('.sdd/config.json', '{"schema_version": 2, "schema_version": 2}')
        self.assertIn('duplicate key schema_version', self.cli('--features', code=2))

    def test_migration_deterministic_and_mixed_cutover_rejected(self):
        from ralph_config import migrate_v1

        fixture = (SOURCE / 'fixtures/ralph-v1.json').read_text()
        self.assertEqual(migrate_v1(json.loads(fixture)), (self.config, self.foundation))
        self.assertEqual(self.foundation['checkpoints']['T018']['mode'], 'manual_baseline')
        self.feature('alpha')
        self.write('.sdd/config.json', fixture)
        self.assertIn('Mixed v1/v2 configuration', self.cli('--features', code=2))

    def test_feature_template_selects_automatically_and_completed_feature_exits(self):
        template = (SOURCE.parent / '.sdd/templates/ralph.feature.json').read_text()
        self.feature('alpha', done=True)
        self.feature('beta')
        self.write('specs/beta/ralph.json', template)
        self.commit_fixture()
        self.assertIn('alpha: 1/1', self.cli('--feature', 'alpha'))
        self.assertEqual(self.calls(), [])
        self.assertFalse((self.repo / '.sdd/logs').exists())
        self.assertIn('beta: 0/1', self.cli())
        self.assertIn('- [x] T001', (self.repo / 'specs/beta/tasks.md').read_text())


class ExecutionSafetyTest(LegacyRepository):
    def test_completed_legacy_fixture_cutover_preserves_archive_and_evidence(self):
        from ralph_config import migrate_v1

        global_path = '.sdd/config.json'
        feature_dir = f'specs/{FOUNDATION}'
        taskfile = self.repo / feature_dir / 'tasks.md'
        taskfile.write_text(taskfile.read_text().replace('- [ ]', '- [x]'))
        archive = '.sdd/logs/T018-legacy/attempt-1/review.log'
        self.write(archive, 'legacy review evidence\n')
        self.write(f'{feature_dir}/progress.md',
                   f'## T018 — human approval\n\n- Status: APPROVED\n'
                   f'- Date: 2026-11-30T00:44:10+02:00\n- Evidence: {archive}\n')
        baseline = 'tests/visual/baselines/shell-desktop.png'
        self.write(baseline, 'approved bytes')
        self.commit_fixture()
        protected = {name: (self.repo / name).read_bytes()
                     for name in (archive, baseline, f'{feature_dir}/tasks.md', f'{feature_dir}/progress.md')}
        approvals = self.cli('--approvals')
        legacy = json.loads((self.repo / global_path).read_text())
        for _ in range(2):
            config, profile = migrate_v1(legacy)
            for name, data in ((global_path, config), (f'{feature_dir}/ralph.json', profile)):
                self.write(name, json.dumps(data, indent=2) + '\n')
            self.assertIn('26/26 complete', self.cli('--dry-run'))
            self.assertEqual(self.cli('--approvals'), approvals)
            self.assertIn('No historical execution statistics', self.cli('--stats'))
            self.assertEqual({name: (self.repo / name).read_bytes() for name in protected}, protected)
        self.assertEqual(self.calls(), [])
        self.assertFalse((self.repo / f'.sdd/logs/{FOUNDATION}').exists())

    def test_stale_branch_and_worktree_resume(self):
        self.env['RALPH_TEST_STATUS'] = 'FAIL'
        head = self.git('rev-parse', 'HEAD')
        self.cli('--max-retries', '0', code=2)
        state = self.repo / f'.git/ralph/{FOUNDATION}/active.json'
        self.assertTrue(state.is_file())
        count = len(self.calls())
        self.git('branch', '-m', 'other')
        self.assertIn('Resume state mismatch', self.cli('--resume', code=2))
        self.git('branch', '-m', 'fixture')
        self.write('fixture-change.txt', 'foreign change')
        self.assertIn('Resume state mismatch', self.cli('--resume', code=2))
        self.assertEqual(len(self.calls()), count)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)

    def test_controlled_resume_and_scoped_decision(self):
        self.env['RALPH_TEST_STATUS'] = 'NEEDS_APPROVAL'
        self.cli('--max-retries', '0', code=3)
        del self.env['RALPH_TEST_STATUS']
        self.cli('--resume', '--approve', 'T002', '--reason', 'fixture scope')
        state = self.repo / f'.git/ralph/{FOUNDATION}'
        self.assertFalse((state / 'active.json').exists())
        self.assertEqual(json.loads((state / 'human-decisions.json').read_text())['history'][0]['identity']['feature'], FOUNDATION)
        log = self.repo / f'.sdd/logs/{FOUNDATION}'
        self.assertEqual(len(list((log / 'runs').glob('*/T002/attempt-*/implement.log'))), 2)

    def test_reviewer_mutation_prevents_commit(self):
        self.env['RALPH_TEST_REVIEW_MUTATION'] = '1'
        head = self.git('rev-parse', 'HEAD')
        self.assertIn('Worktree changed during review', self.cli('--max-retries', '0', code=2))
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertEqual(self.git('diff', '--cached', '--name-only'), '')

    def test_prepublished_commit_recovers_without_review_or_duplicate_commit(self):
        head = self.git('rev-parse', 'HEAD')
        log = f'.git/ralph/{FOUNDATION}'
        self.write('.git/hooks/reference-transaction',
                   f'#!/bin/sh\nif [ "$1" = committed ] && [ -f {log}/finalization.json ]; then\n'
                   f'  cp {log}/finalization.json {log}/saved.json\nfi\n')
        (self.repo / '.git/hooks/reference-transaction').chmod(0o755)
        self.cli('--max-retries', '0')
        committed = self.git('rev-parse', 'HEAD')
        self.assertEqual(self.git('rev-parse', 'HEAD^'), head)
        self.assertEqual(set(self.git('diff-tree', '--no-commit-id', '--name-only', '-r', committed).splitlines()),
                         {'fixture-change.txt', f'specs/{FOUNDATION}/tasks.md', f'specs/{FOUNDATION}/progress.md'})
        (self.repo / log / 'saved.json').rename(self.repo / log / 'finalization.json')
        count = len(self.calls())
        self.assertIn('Recovered local commit', self.cli('--resume'))
        self.assertEqual(self.git('rev-parse', 'HEAD'), committed)
        self.assertEqual(len(self.calls()), count)

    def test_git_ref_failure_reconciles_only_prepared_tree(self):
        head = self.git('rev-parse', 'HEAD')
        self.write('.git/hooks/reference-transaction', '#!/bin/sh\n[ "$1" != prepared ]\n')
        hook = self.repo / '.git/hooks/reference-transaction'
        hook.chmod(0o755)
        self.cli('--max-retries', '0', code=2)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertTrue((self.repo / f'.git/ralph/{FOUNDATION}/finalization.json').is_file())
        hook.unlink()
        count = len(self.calls())
        self.cli('--resume')
        self.assertEqual(self.git('rev-parse', 'HEAD^'), head)
        self.assertEqual(len(self.calls()), count)


class VerificationTest(ProfileRepository):
    def test_foundation_gate_activation_and_combined_schedule(self):
        from ralph_verify import plan

        early, pending = plan(self.config, self.foundation, 'T002', {'T001'})
        self.assertEqual([check['argv'] for check in early][-3:],
                         [['npm', 'run', 'lint'], ['npm', 'run', 'format:check'], ['npm', 'run', 'build']])
        self.assertTrue(any('T024' in line for line in pending))
        completed = {'T001', 'T002', 'T003', 'T019', 'T025'}
        later, pending = plan(self.config, self.foundation, 'T024', completed)
        self.assertEqual([check['argv'] for check in later], [['npm', 'run', 'verify']])
        self.assertEqual(pending, [])
        final, _ = plan(self.config, self.foundation, 'T020', completed | {'T024'})
        self.assertEqual([check.get('argv') for check in final[:3]],
                         [['npm', 'ci'], ['npm', 'ls', '--depth=0'], ['npm', 'run', 'verify']])
        self.assertEqual([check['smoke']['script'] for check in final[3:]], ['dev', 'preview'])

    def test_mature_targeted_then_mandatory_once(self):
        target = 'tests/e2e/fixture.spec.js'
        self.write(target, 'fixture')
        self.feature('alpha', {'verification': {
            'commands': {'target': {'argv': ['npm', 'run', 'test:e2e', '--', target],
                                    'required_files': [target]}},
            'task_checks': {'T001': ['target', 'project-verify']},
        }})
        self.commit_fixture()
        self.cli('--max-retries', '0')
        npm = [call for call in self.calls() if call[:2] == ['npm', 'run']]
        self.assertEqual(npm, [['npm', 'run', 'test:e2e', '--', target], ['npm', 'run', 'verify']])

    def test_missing_or_weakened_required_script_prevents_review(self):
        self.feature('alpha')
        self.write('package.json', '{"scripts": {"verify": "echo skipped"}}')
        self.commit_fixture()
        head = self.git('rev-parse', 'HEAD')
        self.assertIn('must run the configured fail-fast gate chain', self.cli('--max-retries', '0', code=2))
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 1)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)

    def test_success_exit_without_required_test_results_prevents_review(self):
        self.feature('alpha')
        self.commit_fixture()
        head = self.git('rev-parse', 'HEAD')
        self.env['RALPH_TEST_NO_TESTS'] = 'test:visual'
        self.assertIn('Required tests must run and pass: test:visual', self.cli('--max-retries', '0', code=2))
        del self.env['RALPH_TEST_NO_TESTS']
        self.env['RALPH_TEST_SKIPPED_TESTS'] = 'test:e2e'
        self.assertIn('Required tests must run and pass: test:e2e',
                      self.cli('--resume', '--max-retries', '0', code=2))
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertEqual([call[call.index('--sandbox') + 1] for call in self.calls() if call[0] == 'codex'],
                         ['workspace-write', 'workspace-write'])

    def test_staged_profile_runs_slice_milestone_and_full_final_gate(self):
        commands = {name: {'argv': ['npm', 'run', name]}
                    for name in ('lint', 'format:check', 'test:unit', 'build')}
        self.feature('alpha', {'verification': {
            'profile': 'staged', 'commands': commands, 'final_task': 'T003',
            'routine_checks': ['lint', 'format:check'],
            'task_checks': {'T001': ['test:unit', 'lint'], 'T002': ['build']},
        }})
        taskfile = self.repo / 'specs/alpha/tasks.md'
        taskfile.write_text(taskfile.read_text() + '- [ ] T002 Integration\n  - Prerequisites — T001.\n'
                            '- [ ] T003 Final regression\n  - Prerequisites — T002.\n')
        self.commit_fixture()
        self.cli('--autopilot', '--all')
        self.assertEqual([call[2] for call in self.calls() if call[:2] == ['npm', 'run']],
                         ['test:unit', 'lint', 'format:check', 'build', 'lint', 'format:check', 'verify'])

    def test_mature_profile_cannot_waive_or_shadow_global_verification(self):
        self.feature('alpha', {'verification': {'profile': 'bootstrap'}})
        self.assertIn('unapproved verification profile', self.cli(code=2))
        self.feature('alpha', {'verification': {'commands': {'project-verify': {'argv': ['npm', 'run', 'lint']}}}})
        self.assertIn('feature commands shadow global commands', self.cli(code=2))
        self.assertEqual(self.calls(), [])

    def test_mandatory_failure_preserves_baselines_and_blocks_commit(self):
        self.feature('alpha')
        self.write('tests/visual/baselines/fixture.png', 'approved bytes')
        self.commit_fixture()
        head = self.git('rev-parse', 'HEAD')
        self.env['RALPH_TEST_FAIL_CHECK'] = 'verify'
        self.cli('--max-retries', '0', code=2)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertEqual((self.repo / 'tests/visual/baselines/fixture.png').read_text(), 'approved bytes')
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 1)

    def test_same_task_id_executes_and_resumes_only_its_feature(self):
        self.feature('alpha')
        self.feature('beta')
        self.commit_fixture()
        self.env['RALPH_TEST_STATUS'] = 'NEEDS_APPROVAL'
        self.cli('--feature', 'alpha', '--max-retries', '0', code=3)
        self.assertIn('No resumable execution state',
                      self.cli('--feature', 'beta', '--resume', '--approve', 'T001', '--reason', 'wrong', code=2))
        self.assertFalse((self.repo / '.git/ralph/beta/human-decisions.json').exists())
        del self.env['RALPH_TEST_STATUS']
        self.cli('--feature', 'alpha', '--resume', '--approve', 'T001', '--reason', 'fixture')
        # Make the next fixture Developer output a different changed file.
        self.env['RALPH_TEST_FILE'] = 'beta-change.txt'
        self.cli('--feature', 'beta')
        self.assertTrue((self.repo / '.git/ralph/alpha/human-decisions.json').exists())
        self.assertTrue(list((self.repo / '.sdd/logs/beta/runs').glob('*/T001/attempt-1/implement.log')))
        self.assertIn('- [x] T001', (self.repo / 'specs/beta/tasks.md').read_text())
        for feature in ('alpha', 'beta'):
            stats = self.cli('--feature', feature, '--stats')
            self.assertIn('Completed tasks: 1/1', stats)
            self.assertIn('T001', stats)
        self.assertFalse((self.repo / '.git/ralph/beta/human-decisions.json').exists())


class ImageTest(ProfileRepository):
    def test_exact_order_opt_out_and_inheritance_for_both_roles(self):
        default = self.image('styles 1.png')
        screen = self.image('stock 1.png')
        self.image('unrelated 1.png')
        self.feature('alpha', {'images': {'default': [default], 'tasks': {
            'T001': [default, screen], 'T002': [],
        }}})
        self.tasks('alpha', ''.join(f'- [ ] T{i:03} Fixture\n  - Prerequisites — approved.\n'
                                    for i in range(1, 4)))
        self.commit_fixture()
        self.cli('--all')
        calls = [call for call in self.calls() if call[0] == 'codex']
        self.assertEqual(
            [[arg for index, arg in enumerate(call) if call[index - 1] == '--image'] for call in calls],
            [[str(self.repo / default), str(self.repo / screen)]] * 2
            + [[]] * 2 + [[str(self.repo / default)]] * 2,
        )

    def test_missing_and_escaped_images_prevent_codex(self):
        name = 'docs/design/screens/missing.png'
        self.feature('alpha', {'images': {'default': [name]}})
        self.commit_fixture()
        self.assertIn('Missing regular file', self.cli(code=2))
        self.write('external.png', 'external')
        (self.repo / name).parent.mkdir(parents=True)
        (self.repo / name).symlink_to(self.repo / 'external.png')
        self.assertIn('Symlink path is unsupported', self.cli(code=2))
        self.assertEqual(self.calls(), [])

    def test_rejects_invalid_image_file_before_start(self):
        name = 'docs/design/screens/bad.png'
        self.write(name, 'not an image')
        self.feature('alpha', {'images': {'default': [name]}})
        self.commit_fixture()
        self.assertIn('Invalid image signature', self.cli(code=2))
        self.assertEqual(self.calls(), [])


class GitGuardTest(LegacyRepository):
    def test_linked_worktree_uses_same_repository_lock(self):
        import fcntl

        linked = self.repo.parent / 'linked'
        self.git('worktree', 'add', '-qb', 'linked-branch', str(linked))
        with (self.repo / '.git/ralph-controller.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.repo = linked
            self.assertIn('Another controller is already running', self.cli(code=2))
        self.assertEqual(self.calls(), [])

    def test_staged_or_changed_head_blocks_resume(self):
        self.env['RALPH_TEST_STATUS'] = 'FAIL'
        self.cli('--max-retries', '0', code=2)
        self.git('add', 'fixture-change.txt')
        self.assertIn('Git HEAD/index changed', self.cli('--resume', code=2))
        self.git('commit', '-qm', 'fixture advances HEAD')
        self.assertIn('Resume state mismatch', self.cli('--resume', code=2))
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 1)

    def test_foundation_human_baseline_evidence_retained(self):
        taskfile = f'specs/{FOUNDATION}/tasks.md'
        old = (self.repo / taskfile).read_text()
        self.write(taskfile, old.replace('- [ ] T018', '- [x] T018'))
        self.write(f'specs/{FOUNDATION}/progress.md',
                   '## T018 — human approval fixture\n\n- Status: APPROVED\n- Date: 2026-11-30T00:44:10+02:00\n')
        for image in ('shell-desktop.png', 'shell-mobile.png'):
            self.write(f'tests/visual/baselines/{image}', 'fixture baseline')
        self.commit_fixture()
        self.assertIn('T018 approval 2026-11-30T00:44:10+02:00', self.cli('--approvals'))
        self.assertFalse((self.repo / f'.git/ralph/{FOUNDATION}/human-decisions.json').exists())
        self.cli('--max-retries', '0')
        self.assertEqual(self.git('diff', 'HEAD^', '--name-only', '--', 'tests/visual/baselines'), '')
