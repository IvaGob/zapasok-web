# zapasOk Ralph Loop — v1

Linux/Ubuntu, Python 3.10+, Node 24.15.0, npm 11.12.1, authenticated Codex CLI.
No Python dependencies beyond the standard library. This profile is specifically
for the approved `001-frontend-foundation/tasks.md` (26 tasks).

## Setup

Extract the archive at the repository root without overwriting existing files.
Keep existing notification scripts; the loop plays the included WAV directly.
Add the following explicit override to the end of AGENTS.md (and review it):

> In controller-managed Ralph Loop mode, the loop controller owns task selection,
> tasks.md checkboxes, progress.md updates and Git commits. The implementation
> agent must report evidence in its structured result instead of editing task
> checkboxes or progress.md. This overrides the earlier agent-side progress and
> task marking instructions only in controller-managed mode. The controller
> records accepted tasks after independent verification and read-only review.
> T018 remains a human-only checkpoint; the agent cannot approve baselines.

Ensure these paths are ignored in `.gitignore`: `.sdd/logs/`, `.sdd/artifacts/`,
`node_modules/`, `dist/`, `test-results/`, `playwright-report/`, `__pycache__/`.
Before running, review the approved planning files, controller and Git diff and
commit them on a dedicated feature branch. Do not run on master/main.

```
python3 -m unittest discover -s scripts -p test_loop.py
python3 scripts/loop.py --status
python3 scripts/loop.py --dry-run
python3 scripts/loop.py --iterations 1 --max-retries 0 --allow-network
```

`--allow-network` enables network access for the implementation agent's workspace
sandbox, needed for dependency installation and local browser tests. Use only
when you trust this repository and its dependencies. The controller itself runs
npm scripts on the host outside Codex's sandbox; inspect these scripts/dependencies,
use a dedicated account/container if needed, and keep real credentials out of the
environment. No sandbox bypass, no sudo and no automatic push are used. Reviewer
runs in read-only mode. The controller is not a security boundary.

Commands: `--iterations N` (1–30), `--all` (bounded to 30 tasks, stops at T018),
`--max-retries N` (0–3 additional attempts), `--silent`, `--status`, `--dry-run`,
`--resume`. Default: one task, one additional retry. Each task opens a fresh developer
and reviewer session. The controller commits accepted tasks locally, not remotely.
See `.sdd/logs/Txxx-*/attempt-*/` for per-command output and archived test reports.
Use Ctrl+C to stop. After failure, inspect `git status`, `git diff`, untracked files
and logs before using `--resume` for that same task. Do not discard changes blindly.
If commit itself failed, inspect the staged changes and progress/checklist before
manual recovery; do not simply rerun. Never run multiple loops on the same checkout.

The controller sets project-local npm cache and browser paths. For manual checks,
set `PLAYWRIGHT_BROWSERS_PATH="$PWD/.sdd/artifacts/browsers"` to use its Chromium.
At T025 host Chromium dependencies may need to be provisioned manually; inspect
errors and use Playwright's documented `install-deps chromium` command if needed.
The loop does not run privileged commands.

## Human approval (T018)

Stop and review `.visual-candidates/shell-desktop.png` and `shell-mobile.png` against
Figma and acceptance criteria. If unsuitable, do not approve; fix the issue under
human supervision and regenerate the candidates. If acceptable, personally create
`tests/visual/baselines/` and copy the two approved images there. Run both `cmp`
checks from T018 and record your approval, environment, names, hashes and results
in `specs/001-frontend-foundation/progress.md`. Personally mark T018 `[x]` in
`tasks.md`, inspect and commit those changes. Then run the loop again. The loop
checks that both baseline files and a T018 progress entry exist; only your review
establishes genuine approval.

## Limitations

Controller automatically runs configured positive suites, selected targeted browser
checks, bootstrap smoke and selected negative checks. The developer must execute
all additional task-specific checks (for example T019 negative visual tests),
measurements and process checks; reviewer inspects their evidence. It is not an
independent proof of every acceptance criterion and AI review can miss defects.
Browser reports are archived from the conventional output directories after each
controller command; other paths or developer-side runs must be archived by the
agent. A task-specific progress log is committed; detailed local logs are ignored.
The configuration is specific to this feature; later specs need new gate mappings.
Standalone reviewer CLI mode is not part of this v1; review runs automatically.
