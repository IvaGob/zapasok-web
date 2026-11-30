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

Commands include `--iterations N` (1–30), `--all` (bounded to 30 tasks),
`--max-retries N` (0–3 additional attempts), `--silent`, `--status`, `--dry-run`,
`--resume`. Default: one task, one additional retry. Each task opens a fresh developer
and reviewer session. The controller commits accepted tasks locally, not remotely.
Past runs link to `.sdd/logs/Txxx-*/attempt-*/`. Current runs use feature-scoped paths below.
Use Ctrl+C to stop. After failure, inspect `git status`, `git diff`, untracked files
and logs before using `--resume` for that same task. Do not discard changes blindly.
If commit itself failed, inspect the staged changes and progress/checklist before
manual recovery; do not simply rerun. Never run multiple loops on the same checkout.

The controller sets project-local npm cache and browser paths. For manual checks,
set `PLAYWRIGHT_BROWSERS_PATH="$PWD/.sdd/artifacts/browsers"` to use its Chromium.
At T025 host Chromium dependencies may need to be provisioned manually; inspect
errors and use Playwright's documented `install-deps chromium` command if needed.
The loop does not run privileged commands.

## Human checkpoints

Use `--feature FEATURE --approvals` to read the current checkout's decision
history. A checkpoint exits with code 3. Inspect its local evidence, then
resume the selected task with one of these commands:

```sh
python3 scripts/loop.py --feature FEATURE --resume --approve TASK --reason "Approval scope"
python3 scripts/loop.py --feature FEATURE --resume --feedback TASK --reason "Requested changes"
```

A decision binds the task and policy revision, checkout, branch, HEAD and
recorded checkpoint snapshot. Controller checkpoints can start with a clean
tree. A matching approval or request for changes leads to fresh independent
checks and review. Ordinary failure resume requires the same working files
and index. Reconcile a state without a trustworthy stop snapshot before
resuming.

The foundation T018 checkpoint is complete. Its original manual decision,
environment, comparisons and hashes remain in the foundation progress log.
Future baseline transitions use a configured `manual_baseline` checkpoint.

1. Configure `baseline_paths` and a `candidates` mapping from each approved
   baseline path to an ignored PNG under `.sdd/artifacts/`. Set
   `approval_evidence` to the required markers in the human progress entry.
   Optional `candidate_checks` lists command IDs for the preliminary candidate
   pass. Without it, the controller runs the task's normal checks.
2. Run the loop to verify and review the candidate. The checkpoint stores the
   candidate hashes and worktree fingerprint. For requested changes, submit
   feedback with the checkout and candidates still matching that checkpoint.
3. Personally place the reviewed candidate bytes at their approved baseline
   paths with an unstaged index, then submit the scoped approval. The
   controller runs the full task verification plan and a read-only review
   against the proposed adoption. If it fails, restore the checkpoint
   baseline bytes before submitting feedback.
4. After a passing adoption review, append a task heading and the required
   evidence markers and candidate SHA-256 values to `progress.md`. Check only
   the selected task and commit those bookkeeping changes with the reviewed
   files. Use `--resume` to validate the commit parent, paths, bytes and
   evidence before dependent tasks proceed.

## Limitations

Controller automatically runs configured positive suites, selected targeted browser
checks, bootstrap smoke and selected negative checks. The developer must execute
all additional task-specific checks (for example T019 negative visual tests),
measurements and process checks; reviewer inspects their evidence. It is not an
independent proof of every acceptance criterion and AI review can miss defects.
Browser reports are archived from the conventional output directories after each
controller command; other paths or developer-side runs must be archived by the
agent. A task-specific progress log is committed; detailed local logs are ignored.

## v2 transition

The repository still uses its v1 configuration. The controller reads it through
a compatibility adapter and can load v2 profiles in repositories with a v2 global
config. The [upgrade plan](docs/tooling/ralph-v2-plan.md) describes the schema and
cutover. The v1 log paths above remain valid for past runs.

Run the offline controller suite and read-only CLI checks with:

```sh
python3 -B -m unittest discover -s scripts -p 'test_loop*.py'
python3 -B scripts/loop.py --version
python3 -B scripts/loop.py --features
python3 -B scripts/loop.py --doctor
python3 -B scripts/loop.py --feature 001-frontend-foundation --dry-run
```

New attempt evidence goes under `.sdd/logs/<feature>/runs/`. Use
`git rev-parse --absolute-git-dir` to locate the worktree's Git directory.
Inside it, `ralph/<feature>/` holds authoritative resume and decision state and
any pending finalization journal. After a failed finalization, inspect that
journal and the Git index, then use `--feature <slug> --resume` from the same
branch and worktree. The controller only resumes a matching snapshot or an
exact prepared commit. Git plumbing publishes the verified and reviewed tree
using a conditional ref update. Porcelain commit hooks and automatic commit
signing do not run on this path.


## Retries, statistics and notifications

Codex role logs use JSONL on stdout and a separate stderr file. Confirmed
usage exhaustion, credential rejection, CLI errors and unknown terminal
failures stop and preserve local evidence. Confirmed rate and network
failures use configured bounded exponential backoff. Actionable Developer,
verification and Reviewer failures share the per-task retry budget. Attempt
numbers continue across controlled resumes, and subsequent Developer
sessions receive the previous attempt's local evidence path. The controller
returns 2 for execution failures and 130 for interruption.

```sh
python3 scripts/loop.py --stats
python3 scripts/loop.py --feature FEATURE --stats
```

The report uses `.sdd/logs/<feature>/statistics.sqlite3` read-only. The
database records attempts and phase boundaries, explicit token fields by
role, and human stop events. Timing uses a monotonic clock during execution
and includes measured backoff. Pending phases can have incomplete timing.
An automatic retry counts toward the report's retry total, and a later
invocation continues the attempt sequence. Completed work from before
statistics collection has no historical timing or token data.

The v2 `notifications` configuration accepts `audio` and `desktop` booleans.
Audio defaults on and desktop delivery via `notify-send` defaults off.
`--silent` disables both. Notification text uses the feature slug, task ID
and a fixed execution status. Each delivery has a bounded timeout, and
delivery failures leave execution results intact.
