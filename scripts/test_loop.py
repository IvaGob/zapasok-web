import unittest
from loop import parse_tasks, Stop, protected, play, stop_sound
from unittest.mock import patch, Mock

class ParserTest(unittest.TestCase):
    def test_document_order(self):
        text = '- [x] T001 First\n  - Prerequisites — approved.\n- [ ] T025 Second\n  - Prerequisites — T001.\n- [ ] T018 **Human approval required** — review\n  - Prerequisites — T025.\n'
        tasks = parse_tasks(text)
        self.assertEqual([t.id for t in tasks], ['T001','T025','T018'])
        self.assertTrue(tasks[0].done)
        self.assertTrue(tasks[-1].human)
        self.assertEqual(tasks[-1].deps, ('T025',))
    def test_forward_dependency(self):
        with self.assertRaises(Stop):
            parse_tasks('- [ ] T001 Bad\n  - Prerequisites — T002.\n')
    def test_checked_with_unchecked_prereq(self):
        with self.assertRaises(Stop):
            parse_tasks('- [ ] T001 First\n  - Prerequisites — approved.\n- [x] T002 Second\n  - Prerequisites — T001.\n')
    def test_protected(self):
        self.assertEqual(protected({'src/App.jsx','docs/design/a.png','tests/visual/baselines/a.png','specs/f/tasks.md','docs/development.md'},'f'), ['docs/design/a.png','specs/f/tasks.md','tests/visual/baselines/a.png'])

class SoundTest(unittest.TestCase):
    def test_stop_events(self):
        self.assertEqual(stop_sound(Stop('NEEDS_APPROVAL: review')), 'needs-approval')
        self.assertEqual(stop_sound(Stop('BLOCKED: package')), 'blocked')
        self.assertEqual(stop_sound(Stop('Retry limit reached')), 'task-failed')

    @patch('loop.subprocess.run')
    @patch('loop.shutil.which', return_value=None)
    def test_missing_player_is_ok(self, which, run):
        play('task-complete')
        run.assert_not_called()

    @patch('loop.subprocess.run')
    @patch('loop.shutil.which', side_effect=lambda name: '/bin/' + name)
    def test_fallback_on_playback_error(self, which, run):
        run.side_effect = [Mock(returncode=1), Mock(returncode=0)]
        play('task-complete')
        self.assertEqual(run.call_count, 2)
        self.assertEqual(run.call_args_list[0].args[0][0], '/bin/paplay')
        self.assertEqual(run.call_args_list[1].args[0][0], '/bin/aplay')

if __name__ == '__main__': unittest.main()
