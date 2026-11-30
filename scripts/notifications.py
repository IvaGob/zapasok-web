"""Best-effort, bounded notifications for controller events."""
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOUNDS_DIR = ROOT / '.sdd' / 'sounds'
LABELS = {
    'task-complete': 'Task complete',
    'feature-complete': 'Feature complete',
    'needs-approval': 'Human decision needed',
    'task-failed': 'Execution stopped',
    'retry': 'Retrying',
    'blocked': 'Task blocked',
    'usage-exhausted': 'Codex usage exhausted',
    'network-error': 'Network error',
    'loop-start': 'Loop started',
    'loop-resume': 'Loop resumed',
}


def deliver(executable, *arguments):
    try:
        path = shutil.which(executable)
        return bool(path and subprocess.run(
            [path, *arguments], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, timeout=5, check=False).returncode == 0)
    except (OSError, subprocess.SubprocessError):
        return False


def play_sound(filename):
    sound = SOUNDS_DIR / filename
    if sound.is_file():
        for player in ('paplay', 'aplay'):
            if deliver(player, str(sound)):
                return


def play(event='task-complete'):
    filename = f'{event}.wav'
    if event in ('usage-exhausted', 'network-error') and not (SOUNDS_DIR / filename).is_file():
        filename = 'task-failed.wav'
    play_sound(filename)


def task_completed():
    play('task-complete')


def stop_sound(error):
    outcome = getattr(error, 'outcome', None)
    code = outcome.value if outcome is not None else str(error).split(':', 1)[0]
    return {'NEEDS_APPROVAL': 'needs-approval', 'BLOCKED': 'blocked',
            'USAGE_LIMIT': 'usage-exhausted', 'NETWORK_ERROR': 'network-error'}.get(code, 'task-failed')


class Notifier:
    def __init__(self, settings, silent, feature, task=''):
        self.audio = not silent and settings.get('audio', True)
        self.desktop = not silent and settings.get('desktop', False)
        self.feature = feature if re.fullmatch(r'[a-z0-9][a-z0-9-]*', feature) else ''
        self.task = task

    def send(self, event):
        if event not in LABELS:
            return
        if self.audio:
            try:
                play(event)
            except OSError:
                pass
        if self.desktop:
            task = self.task if re.fullmatch(r'T[0-9]{3}', self.task) else ''
            scope = ' '.join(filter(None, (self.feature, task)))
            deliver('notify-send', '--app-name=Ralph Loop', '--expire-time=4000', '--',
                    f'Ralph Loop {scope}'.rstrip(), LABELS[event])


if __name__ == '__main__':
    task_completed()
