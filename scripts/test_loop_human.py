import hashlib
import json

from test_loop_integration import ProfileRepository


class HumanTest(ProfileRepository):
    def setUp(self):
        super().setUp()
        self.feature('alpha', {'checkpoints': {'T001': {'mode': 'controller', 'instruction': 'Inspect scope'}}})
        self.feature('beta')
        self.commit_fixture()

    def approve(self, task='T001', code=0):
        return self.cli('--feature', 'alpha', '--resume', '--approve', task, '--reason', 'human scope',
                        '--max-retries', '0', code=code)

    def test_clean_checkpoint_matching_approval_requires_checks_and_review(self):
        self.assertIn('NEEDS_APPROVAL', self.cli('--feature', 'alpha', code=3))
        self.assertIn('NEEDS_APPROVAL', self.cli('--feature', 'alpha', '--resume', code=3))
        self.assertEqual(self.calls(), [])
        self.approve()
        self.assertEqual([call[0] for call in self.calls() if call[0] in ('codex',) or 'verify' in call],
                         ['codex', 'npm', 'codex'])
        report = self.cli('--feature', 'alpha', '--approvals')
        self.assertIn('T001 approval', report)
        self.assertIn('alpha controller/', report)
        self.assertIn('accepted', report)
        self.assertIn('No recorded', self.cli('--feature', 'beta', '--approvals'))

    def test_rejected_and_stale_decisions(self):
        self.approve(code=2)
        self.cli('--feature', 'alpha', code=3)
        self.assertIn('matching active task', self.approve('T002', code=2))
        self.git('commit', '--allow-empty', '-qm', 'different HEAD')
        self.assertIn('Resume state mismatch', self.approve(code=2))
        self.assertIn('No recorded', self.cli('--feature', 'alpha', '--approvals'))
        self.assertEqual(self.calls(), [])

    def test_feedback_and_adverse_review(self):
        self.cli('--feature', 'alpha', code=3)
        self.env['RALPH_TEST_REVIEW_STATUS'] = 'FAIL'
        head = self.git('rev-parse', 'HEAD')
        result = self.cli('--feature', 'alpha', '--resume', '--feedback', 'T001', '--reason', 'requested change',
                          '--max-retries', '0', code=2)
        self.assertIn('REVIEW_FAILED', result)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)
        self.assertIn('changes-requested', self.cli('--feature', 'alpha', '--approvals'))


class BaselineTest(ProfileRepository):
    baseline = 'tests/visual/baselines/shell.png'
    candidate = '.sdd/artifacts/shell.png'
    png = b'\x89PNG\r\n\x1a\n'

    def setUp(self):
        super().setUp()
        self.feature('alpha', {'checkpoints': {'T001': {
            'mode': 'manual_baseline', 'instruction': 'Review candidate',
            'baseline_paths': [self.baseline], 'candidates': {self.baseline: self.candidate},
            'approval_evidence': ['Human approved fixture'],
        }}})
        self.write(self.baseline, 'old baseline')
        self.commit_fixture()
        self.write(self.candidate, '')
        (self.repo / self.candidate).write_bytes(self.png)
        self.head = self.git('rev-parse', 'HEAD')

    def prepare(self):
        self.cli('--feature', 'alpha', code=3)
        self.assertEqual((self.repo / self.baseline).read_text(), 'old baseline')
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.head)

    def approve(self, code):
        return self.cli('--feature', 'alpha', '--resume', '--approve', 'T001', '--reason', 'human approved',
                        '--max-retries', '0', code=code)

    def adopt(self):
        (self.repo / self.baseline).write_bytes(self.png)
        self.assertIn('Reviewed', self.approve(3))

    def commit_adoption(self):
        self.tasks('alpha', '- [x] T001 Fixture\n  - Prerequisites — approved.\n')
        self.write('specs/alpha/progress.md', '## T001\n\nHuman approved fixture\n'
                   + hashlib.sha256(self.png).hexdigest() + '\n')
        self.commit_fixture()

    def test_intentional_baseline_evolution(self):
        self.prepare()
        self.adopt()
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.head)
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 3)
        self.assertEqual(sum('verify' in call for call in self.calls()), 2)
        self.commit_adoption()
        self.assertIn('Validated human baseline commit', self.cli('--feature', 'alpha', '--resume'))
        self.assertEqual(self.git('rev-parse', 'HEAD^'), self.head)

    def test_changed_candidate_hash_is_rejected(self):
        self.prepare()
        (self.repo / self.candidate).write_bytes(self.png + b'changed')
        (self.repo / self.baseline).write_bytes(self.png)
        self.assertIn('candidate hashes changed', self.approve(2))

    def test_unauthorized_replacement_is_rejected_before_and_after_review(self):
        self.prepare()
        self.write(self.baseline, 'wrong baseline')
        self.assertIn('Protected files or baselines changed', self.approve(2))
        self.adopt()
        self.write(self.baseline, 'changed after review')
        self.commit_adoption()
        self.assertIn('does not match', self.cli('--feature', 'alpha', '--resume', code=2))

    def test_candidate_checks_do_not_replace_mandatory_adoption_checks(self):
        path = 'specs/alpha/ralph.json'
        config = json.loads((self.repo / path).read_text())
        config['checkpoints']['T001']['candidate_checks'] = ['functional-e2e']
        self.config['verification']['commands']['functional-e2e'] = {'argv': ['npm', 'run', 'test:e2e']}
        self.write_json('.sdd/config.json', self.config)
        self.write_json(path, config)
        self.commit_fixture()
        self.head = self.git('rev-parse', 'HEAD')
        self.env['RALPH_TEST_FAIL_CHECK'] = 'verify'
        self.prepare()
        self.assertEqual(sum('test:e2e' in call for call in self.calls()), 1)
        (self.repo / self.baseline).write_bytes(self.png)
        self.assertIn('VALIDATION_FAILED', self.approve(2))
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 2)

    def test_preliminary_generation_starts_without_png_and_freezes_verified_bytes(self):
        path = 'specs/alpha/ralph.json'
        config = json.loads((self.repo / path).read_text())
        config['verification'] = {'commands': {
            'capture': {'argv': ['npm', 'run', 'test:e2e']},
            'capture-alias': {'argv': ['npm', 'run', 'test:e2e']},
        }}
        config['checkpoints']['T001']['candidate_checks'] = ['capture', 'capture-alias']
        self.write_json(path, config)
        self.commit_fixture()
        self.head = self.git('rev-parse', 'HEAD')
        (self.repo / self.candidate).unlink()
        prompt = self.trace.with_name('manual-prompt')
        self.env['RALPH_TEST_SCRIPT'] = json.dumps({
            '1/implement': {'prompt_file': str(prompt)},
            '1/review': {'malformed': True},
        })
        self.env['RALPH_TEST_WRITE_CANDIDATE'] = self.candidate
        self.cli('--feature', 'alpha', '--autopilot', code=3)
        self.assertIn('Future human adoption is expected', prompt.read_text())
        self.assertEqual(self.calls().count(['npm', 'run', 'test:e2e']), 1)
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 3)
        scope = json.loads((self.repo / '.git/ralph/alpha/active.json').read_text())['checkpoint']
        self.assertEqual(scope['mode'], 'manual_baseline')
        self.assertEqual(scope['candidate_hashes'][self.baseline][1], hashlib.sha256(self.png).hexdigest())

    def test_candidate_mutation_during_review_stops_before_checkpoint(self):
        self.env['RALPH_TEST_SCRIPT'] = json.dumps({'1/review': {'mutate_artifact': self.candidate}})
        self.assertIn('changed during review', self.cli('--feature', 'alpha', '--autopilot', code=2))
        state = json.loads((self.repo / '.git/ralph/alpha/active.json').read_text())
        self.assertNotIn('checkpoint', state)
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.head)

    def test_repeat_capture_mutation_blocks_adoption(self):
        repeat = self.repo / '.sdd/artifacts/repeat/shell.png'
        repeat.parent.mkdir()
        repeat.write_bytes(self.png)
        self.prepare()
        repeat.write_bytes(self.png + b'changed')
        (self.repo / self.baseline).write_bytes(self.png)
        self.assertIn('candidate hashes changed', self.approve(2))

    def test_matching_approval_does_not_waive_adoption_review(self):
        self.prepare()
        (self.repo / self.baseline).write_bytes(self.png)
        self.env['RALPH_TEST_REVIEW_STATUS'] = 'FAIL'
        self.assertIn('REVIEW_FAILED', self.approve(2))
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.head)
        state = json.loads((self.repo / '.git/ralph/alpha/active.json').read_text())
        self.assertNotEqual(state['phase'], 'manual-commit')
