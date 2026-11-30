import json
import signal
import sqlite3
import subprocess
import sys
import time
from contextlib import closing

from test_loop_integration import FOUNDATION, LegacyRepository, ProfileRepository


class StatisticsTest(ProfileRepository):
    def test_read_only_without_database_and_with_completed_feature(self):
        self.feature('alpha', done=True)
        self.commit_fixture()
        self.assertIn('No historical execution statistics', self.cli('--stats'))
        self.assertFalse((self.repo / '.sdd/logs').exists())
        self.assertEqual(self.calls(), [])

    def test_attempts_tokens_and_human_stops_persist_across_invocations(self):
        self.feature('alpha', {'checkpoints': {'T001': {'mode': 'controller', 'instruction': 'Inspect'}}})
        self.feature('beta', done=True)
        self.commit_fixture()
        self.cli('--feature', 'alpha', code=3)
        self.cli('--feature', 'alpha', '--resume', code=3)
        self.env['RALPH_TEST_USAGE'] = json.dumps({'input_tokens': 14, 'output_tokens': 9, 'total_tokens': 'invalid'})
        self.cli('--feature', 'alpha', '--resume', '--approve', 'T001', '--reason', 'fixture approval')
        dbpath = self.repo / '.sdd/logs/alpha/statistics.sqlite3'
        before = dbpath.read_bytes(), dbpath.stat().st_mtime_ns
        result = self.cli('--feature', 'alpha', '--stats')
        for text in ('Completed tasks: 1/1', 'Human stops: 1', 'Total attempts: 1', 'COMPLETED=1',
                     'Developer token reporting coverage: 1/1', 'input_tokens=14', 'output_tokens=9',
                     'Reviewer token reporting coverage: 0/1', 'Reviewer tokens: unavailable'):
            self.assertIn(text, result)
        self.assertNotIn('total_tokens=', result)
        self.assertEqual((dbpath.read_bytes(), dbpath.stat().st_mtime_ns), before)
        self.assertIn('No historical', self.cli('--feature', 'beta', '--stats'))
        with closing(sqlite3.connect(dbpath)) as db:
            measured = db.execute('SELECT developer, verification, reviewer, active, git_commit FROM attempts').fetchone()
        self.assertTrue(all(0 < value <= measured[3] for value in measured[:3]))
        self.assertEqual(measured[4], self.git('rev-parse', 'HEAD'))

    def test_interruption_leaves_identifiable_phase(self):
        self.feature('alpha')
        self.commit_fixture()
        marker = self.repo.parent / 'ready'
        self.env['RALPH_TEST_WAIT'] = str(marker)
        proc = subprocess.Popen([sys.executable, '-B', 'scripts/loop.py', '--silent', '--feature', 'alpha'],
                                cwd=self.repo, env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            deadline = time.monotonic() + 5
            while not marker.exists() and time.monotonic() < deadline:
                time.sleep(.02)
            self.assertTrue(marker.exists())
            # Read while the phase is still in flight, as after an unclean process exit.
            result = self.cli('--feature', 'alpha', '--stats')
            self.assertIn('UNFINISHED phase=implement', result)
            self.assertIn('Developer token reporting coverage: 0/1', result)
        finally:
            proc.send_signal(signal.SIGINT)
            self.assertEqual(proc.wait(timeout=10), 130)
        self.assertIn('INTERRUPTED=1', self.cli('--feature', 'alpha', '--stats'))
        self.assertIn('Resume state mismatch', self.cli('--feature', 'alpha', '--resume', code=2))


class StatisticsRecoveryTest(LegacyRepository):
    def test_recovered_commit_updates_same_attempt_once(self):
        metadata = f'.git/ralph/{FOUNDATION}'
        self.write('.git/hooks/reference-transaction', '#!/bin/sh\n[ "$1" != prepared ]\n')
        hook = self.repo / '.git/hooks/reference-transaction'
        hook.chmod(0o755)
        self.cli('--max-retries', '0', code=2)
        self.assertIn('UNFINISHED phase=finalize', self.cli('--stats'))
        hook.unlink()
        self.cli('--resume')
        result = self.cli('--stats')
        self.assertIn('Total attempts: 1', result)
        self.assertIn('COMPLETED=1', result)
        self.assertIn(self.git('rev-parse', 'HEAD'), result)
        self.assertFalse((self.repo / metadata / 'finalization.json').exists())
