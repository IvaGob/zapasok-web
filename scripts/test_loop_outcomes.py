import json
import tempfile
import unittest
from pathlib import Path

from ralph_outcomes import Failure, Outcome, retry_delay, terminal
from test_loop_integration import LegacyRepository, ProfileRepository


class TerminalTest(unittest.TestCase):
    def test_structured_terminal_and_nonterminal_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            stdout, stderr = (Path(directory) / name for name in ('out', 'err'))
            cases = [
                ('turn.failed', "You've hit your usage limit.", Outcome.USAGE_LIMIT),
                ('turn.failed', 'unexpected status 401 Unauthorized', Outcome.AUTH_ERROR),
                ('turn.failed', 'unexpected status 429 Too Many Requests', Outcome.RATE_LIMIT),
                ('turn.failed', 'unexpected status 429 Too Many Requests: {"error":{"type":"usage_limit_reached"}}, '
                 'request id: omitted', Outcome.USAGE_LIMIT),
                ('turn.failed', 'connection reset by peer', Outcome.NETWORK_ERROR),
                ('turn.failed', '"Usage limit reached"', Outcome.UNKNOWN_ERROR),
                ('item.completed', 'Usage limit reached', Outcome.UNKNOWN_ERROR),
                ('error', 'connection reset by peer', Outcome.UNKNOWN_ERROR),
            ]
            for event, message, outcome in cases:
                with self.subTest(event=event, message=message):
                    stdout.write_text(json.dumps({'type': event, 'error': {'message': message}}))
                    stderr.write_text('')
                    self.assertEqual(terminal(stdout, stderr, 1).outcome, outcome)
            stdout.write_text('')
            stderr.write_text("error: unexpected argument '--json' found\n\nUsage: codex exec")
            self.assertEqual(terminal(stdout, stderr, 2).outcome, Outcome.CLI_ERROR)

    def test_backoff_delay_cap_and_retry_after(self):
        for outcome in (Outcome.NETWORK_ERROR, Outcome.RATE_LIMIT):
            self.assertEqual([retry_delay(Failure(outcome, ''), attempt, {}) for attempt in range(3)], [2, 4, 8])
        self.assertEqual(retry_delay(Failure(Outcome.NETWORK_ERROR, ''), 4, {}), 30)
        self.assertEqual(retry_delay(Failure(Outcome.RATE_LIMIT, '', retry_after=5), 0, {}), 5)
        self.assertIsNone(retry_delay(Failure(Outcome.RATE_LIMIT, '', retry_after=31), 0, {}))


class RetryIntegration(LegacyRepository):
    def test_terminal_stops_keep_partial_edits_and_attempt_sequence(self):
        for message, outcome in (("You've hit your usage limit", 'USAGE_LIMIT'),
                                 ('unexpected status 401 Unauthorized', 'AUTH_ERROR'),
                                 ('unrecognized', 'UNKNOWN_ERROR')):
            with self.subTest(outcome=outcome):
                self.env['RALPH_TEST_DIAGNOSTIC'] = json.dumps(
                    {'type': 'turn.failed', 'error': {'message': message}})
                resume = ('--resume',) if self.calls() else ()
                before = sum(call[0] == 'codex' for call in self.calls())
                self.assertIn(outcome, self.cli(*resume, '--max-retries', '3', code=2))
                self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), before + 1)
                self.assertTrue((self.repo / 'fixture-change.txt').is_file())
        del self.env['RALPH_TEST_DIAGNOSTIC']
        self.assertIn('attempt 4', self.cli('--resume'))


class ConfirmedRetryIntegration(ProfileRepository):
    def setUp(self):
        super().setUp()
        self.config['execution']['backoff_initial_seconds'] = 1
        self.config['execution']['backoff_cap_seconds'] = 1
        self.write_json('.sdd/config.json', self.config)
        self.feature('alpha')
        self.commit_fixture()
        self.env['RALPH_TEST_DIAGNOSTIC'] = json.dumps(
            {'type': 'turn.failed', 'error': {'code': 'connection_reset'}})

    def test_confirmed_transient_obeys_budget_and_preserves_attempt_evidence(self):
        result = self.cli('--max-retries', '3', code=2)
        self.assertEqual(result.count('Delay: 1s'), 3)
        self.assertIn('attempt 4', result)
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 4)
        self.assertIn('Total attempts: 4 | Retries: 3', self.cli('--stats'))
        self.assertEqual((self.repo / 'fixture-change.txt').read_text(), 'reviewed content\n')
        logs = self.repo / '.sdd/logs/alpha/runs'
        self.assertEqual(len(list(logs.glob('*/T001/attempt-*/implement.log'))), 4)

    def test_protected_change_prevents_transient_retry(self):
        self.env['RALPH_TEST_FILE'] = 'AGENTS.md'
        self.assertIn('Protected files', self.cli('--max-retries', '3', code=2))
        self.assertEqual(sum(call[0] == 'codex' for call in self.calls()), 1)
