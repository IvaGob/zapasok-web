import json
import signal
import subprocess
import sys
import time

from test_loop_integration import ProfileRepository


class AutopilotTest(ProfileRepository):
    def setUp(self):
        super().setUp()
        self.feature('alpha')
        self.commit_fixture()
        self.metadata = self.repo / '.git/ralph/alpha'

    def scenario(self, cases):
        self.env['RALPH_TEST_SCRIPT'] = json.dumps(cases)

    def roles(self):
        return [command[command.index('--output-last-message') + 1].split('/')[-1]
                for command in self.calls() if command[0] == 'codex']

    def state(self):
        return json.loads((self.metadata / 'active.json').read_text())

    def test_recovery_after_exhausted_normal_retry_and_independent_checks(self):
        prompt = self.trace.with_name('recovery-prompt')
        self.scenario({'1/review': {'status': 'FAIL', 'summary': 'broken behavior', 'blockers': ['missing check']},
                       '2/implement': {'status': 'FAIL', 'summary': 'repair incomplete'},
                       '3/recovery': {'prompt_file': str(prompt)}})
        self.assertIn('[TASK_DONE]', self.cli('--autopilot'))
        self.assertEqual(self.roles(), ['implement.json', 'review.json', 'implement.json', 'recovery.json',
                                        'review.json'])
        operations = [call for call in self.calls() if call[0] in ('codex', 'npm')]
        self.assertEqual(operations[-2], ['npm', 'run', 'verify'])
        self.assertEqual(operations[-1][operations[-1].index('--sandbox') + 1], 'read-only')
        evidence = prompt.read_text()
        for fragment in ('missing check', 'repair incomplete', 'fingerprint', 'fixture-change.txt'):
            self.assertIn(fragment, evidence)
        self.assertIn('Recovery Agent invocations: 1', self.cli('--stats'))

    def test_repeated_failures_trigger_recovery_early(self):
        self.scenario({f'{n}/implement': {'status': 'FAIL'} for n in (1, 2)})
        self.cli('--autopilot', '--max-retries', '3')
        self.assertEqual(self.roles(), ['implement.json', 'implement.json', 'recovery.json', 'review.json'])

    def test_persistent_budget_and_single_followup(self):
        self.scenario({'1/implement': {'status': 'FAIL'}, '2/recovery': {'status': 'FAIL'},
                       '3/implement': {'status': 'FAIL'}})
        self.cli('--autopilot', '--max-retries', '0', code=2)
        self.assertEqual(self.state()['recovery']['invocations'], 1)
        self.assertEqual(self.roles(), ['implement.json', 'recovery.json', 'implement.json'])
        self.cli('--autopilot', '--resume', code=2)
        self.assertEqual(len(self.roles()), 3)

    def test_malformed_review_retries_without_developer(self):
        self.scenario({'1/review': {'malformed': True}})
        self.cli('--autopilot', '--max-retries', '0')
        self.assertEqual(self.roles(), ['implement.json', 'review.json', 'review.json'])
        self.assertEqual(self.calls().count(['npm', 'run', 'verify']), 2)
        self.assertIn('deterministic INVALID_OUTPUT', self.cli('--stats'))

    def test_transient_network_retried_without_recovery_agent(self):
        self.scenario({'1/implement': {'diagnostic': json.dumps(
            {'type': 'turn.failed', 'error': {'code': 'connection_reset'}})}})
        self.cli('--autopilot', '--max-retries', '0')
        self.assertEqual(self.roles(), ['implement.json', 'implement.json', 'review.json'])
        self.assertIn('deterministic NETWORK_ERROR', self.cli('--stats'))

    def test_failed_independent_check_after_recovery_prevents_commit(self):
        self.scenario({'1/implement': {'status': 'FAIL'}})
        self.env['RALPH_TEST_FAIL_CHECK'] = 'verify'
        before = self.git('rev-parse', 'HEAD')
        self.cli('--autopilot', '--max-retries', '0', code=2)
        self.assertEqual(self.roles(), ['implement.json', 'recovery.json', 'implement.json'])
        self.assertEqual(self.git('rev-parse', 'HEAD'), before)
        self.assertEqual(self.state()['recovery']['failures'][-1]['command'], ['npm', 'run', 'verify'])

    def test_infrastructure_budget_does_not_reset_on_restart(self):
        self.scenario({f'{n}/implement': {'malformed': True} for n in range(1, 5)})
        self.cli('--autopilot', code=2)
        self.assertEqual(self.state()['recovery']['infrastructure'], 3)
        self.cli('--autopilot', code=2)
        self.assertEqual(self.roles(), ['implement.json'] * 4)

    def test_interrupt_persists_guarded_snapshot_and_resumes(self):
        marker = self.trace.with_name('agent-started')
        self.env['RALPH_TEST_WAIT'] = str(marker)
        with subprocess.Popen([sys.executable, '-B', 'scripts/loop.py', '--autopilot', '--silent'],
                              cwd=self.repo, env=self.env, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            deadline = time.monotonic() + 5
            while not marker.exists() and time.monotonic() < deadline:
                time.sleep(.02)
            if not marker.exists():
                proc.kill()
            else:
                proc.send_signal(signal.SIGINT)
            proc.communicate(timeout=10)
            self.assertEqual(proc.returncode, 130)
        self.assertEqual(self.state()['outcome'], 'INTERRUPTED')
        self.assertIn('fixture-change.txt', self.state()['snapshot'])
        del self.env['RALPH_TEST_WAIT']
        self.cli('--autopilot')
        self.assertEqual(self.roles(), ['implement.json', 'implement.json', 'review.json'])

    def test_quota_stops_and_restart_does_not_launch_codex(self):
        self.scenario({'1/implement': {'diagnostic': json.dumps(
            {'type': 'turn.failed', 'error': {'code': 'insufficient_quota'}})}})
        self.assertIn('USAGE_LIMIT', self.cli('--autopilot', code=2))
        self.assertIn('USAGE_LIMIT', self.cli('--autopilot', code=2))
        self.assertEqual(self.roles(), ['implement.json'])

    def test_recovery_protected_change_blocks_verification_and_commit(self):
        self.scenario({'1/implement': {'status': 'FAIL'}, '2/recovery': {'file': 'AGENTS.md'}})
        before = self.git('rev-parse', 'HEAD')
        self.assertIn('Protected files', self.cli('--autopilot', '--max-retries', '0', code=2))
        self.assertEqual(self.roles(), ['implement.json', 'recovery.json'])
        self.assertEqual(self.git('rev-parse', 'HEAD'), before)
        self.assertNotIn(['npm', 'run', 'verify'], self.calls())

    def test_stale_state_archived_after_matching_maintainer_commit(self):
        self.scenario({'1/implement': {'status': 'FAIL'}})
        self.cli('--autopilot', '--max-retries', '0', '--max-recoveries', '0', code=2)
        saved = (self.metadata / 'active.json').read_bytes()
        taskfile = self.repo / 'specs/alpha/tasks.md'
        taskfile.write_text(taskfile.read_text().replace('- [ ] T001', '- [x] T001'))
        self.commit_fixture()
        self.cli('--autopilot', '--feature', 'alpha')
        self.assertFalse((self.metadata / 'active.json').exists())
        archives = list(self.metadata.glob('archived-active-*.json'))
        self.assertEqual([path.read_bytes() for path in archives], [saved])
        self.assertEqual(self.roles(), ['implement.json'])

    def test_manual_checkpoint_preserved_even_after_maintainer_commit(self):
        self.scenario({'1/implement': {'status': 'NEEDS_APPROVAL'}})
        self.cli('--autopilot', code=3)
        saved = (self.metadata / 'active.json').read_bytes()
        self.cli('--autopilot', code=3)
        taskfile = self.repo / 'specs/alpha/tasks.md'
        taskfile.write_text(taskfile.read_text().replace('- [ ] T001', '- [x] T001'))
        self.commit_fixture()
        self.cli('--autopilot', '--feature', 'alpha', code=2)
        self.assertEqual((self.metadata / 'active.json').read_bytes(), saved)
        self.assertEqual(self.roles(), ['implement.json'])

    def test_normal_mode_keeps_normal_retry_pipeline(self):
        self.scenario({'1/implement': {'status': 'FAIL'}})
        self.cli()
        self.assertEqual(self.roles(), ['implement.json', 'implement.json', 'review.json'])
