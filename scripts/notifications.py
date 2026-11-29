import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOUNDS_DIR = ROOT / ".sdd" / "sounds"


def play_sound(filename: str) -> None:
    sound_path = SOUNDS_DIR / filename
    player = shutil.which("paplay") or shutil.which("aplay")

    if not player or not sound_path.is_file():
        return

    try:
        subprocess.run(
            [player, str(sound_path)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=10,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        pass


def task_completed() -> None:
    play_sound("task-complete.wav")


if __name__ == "__main__":
    task_completed()
