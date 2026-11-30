import json
import shutil
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from notifications import LABELS, SOUNDS_DIR, Notifier, play, stop_sound
from ralph_outcomes import Failure, Outcome
from test_loop_integration import SOURCE, ProfileRepository


class NotificationTest(unittest.TestCase):
    def test_every_event_and_desktop_failure_are_bounded(self):
        notifier = Notifier({'audio': False, 'desktop': True}, False, 'alpha', 'T001')
        with patch('notifications.shutil.which', return_value='/bin/notify-send'), patch(
                'notifications.subprocess.run', side_effect=subprocess.TimeoutExpired('notify-send', 5)) as run:
            for event in LABELS:
                notifier.send(event)
            self.assertEqual(run.call_count, len(LABELS))
            for call, status in zip(run.call_args_list, LABELS.values()):
                self.assertEqual(call.args[0][-2:], ['Ralph Loop alpha T001', status])
                self.assertEqual(call.kwargs['timeout'], 5)

    def test_silent_mode_disables_both_channels(self):
        with patch('notifications.deliver') as deliver, patch('notifications.play') as audio:
            Notifier({'desktop': True}, True, 'alpha', 'T001').send('loop-start')
            deliver.assert_not_called()
            audio.assert_not_called()

    def test_missing_asset_and_player_fallback(self):
        self.assertEqual(stop_sound(Failure(Outcome.USAGE_LIMIT, 'private')), 'usage-exhausted')
        self.assertEqual(stop_sound(Failure(Outcome.NETWORK_ERROR, 'private')), 'network-error')
        with tempfile.TemporaryDirectory() as directory:
            sounds = Path(directory)
            (sounds / 'task-failed.wav').touch()
            with patch('notifications.SOUNDS_DIR', sounds), patch('notifications.deliver', return_value=False) as deliver:
                play('network-error')
                self.assertEqual([call.args for call in deliver.call_args_list],
                                 [('paplay', str(sounds / 'task-failed.wav')), ('aplay', str(sounds / 'task-failed.wav'))])

    def test_new_wavs_are_short_distinct_pcm(self):
        samples = set()
        for event in ('usage-exhausted', 'network-error', 'loop-start', 'loop-resume'):
            with wave.open(str(SOUNDS_DIR / f'{event}.wav')) as wav:
                self.assertEqual((wav.getnchannels(), wav.getsampwidth()), (1, 2))
                self.assertLess(wav.getnframes() / wav.getframerate(), 1)
                samples.add(wav.readframes(wav.getnframes()))
        self.assertEqual(len(samples), 4)


class NotificationIntegration(ProfileRepository):
    def test_start_resume_and_terminal_events_survive_delivery_failure(self):
        self.config['notifications'] = {'audio': True, 'desktop': True}
        self.write_json('.sdd/config.json', self.config)
        self.feature('alpha')
        for name in ('notify-send', 'paplay', 'aplay'):
            executable = self.repo.parent / 'bin' / name
            shutil.copyfile(SOURCE / 'fixtures/fake_tool.py', executable)
            executable.chmod(0o755)
        for event in LABELS:
            self.write(f'.sdd/sounds/{event}.wav', 'sound fixture')
        self.commit_fixture()
        for code, expected, flags in (
            ('usage_limit_reached', ['Loop started', 'Codex usage exhausted'], ()),
            ('connection_reset', ['Loop resumed', 'Network error'], ('--resume',)),
        ):
            self.env['RALPH_TEST_DIAGNOSTIC'] = json.dumps(
                {'type': 'turn.failed', 'error': {'code': code, 'message': 'private diagnostic'}})
            self.trace.unlink(missing_ok=True)
            self.cli(*flags, '--max-retries', '0', code=2, silent=False)
            messages = [call[-1] for call in self.calls() if call[0] == 'notify-send']
            self.assertEqual(messages, expected)
            self.assertEqual(sum(call[0] == 'paplay' for call in self.calls()), 2)
            self.assertEqual(sum(call[0] == 'aplay' for call in self.calls()), 2)
        self.trace.unlink()
        del self.env['RALPH_TEST_DIAGNOSTIC']
        self.cli('--resume')
        self.assertFalse(any(call[0] in ('notify-send', 'paplay', 'aplay') for call in self.calls()))
