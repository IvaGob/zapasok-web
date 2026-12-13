# zapasOk Ralph Loop 2.0.0

## Setup

Use Linux/Ubuntu, Python 3.10+, Git, Node 24.15.0, npm 11.12.1, and an
authenticated Codex CLI on PATH. Ralph uses the Python standard library.
Install the frontend's locked dependencies and the Playwright Chromium used by
the controller as described in [Development](docs/development.md). The controller
uses `.sdd/artifacts/npm-cache` and `.sdd/artifacts/browsers`. For manual
verification with that browser, set `PLAYWRIGHT_BROWSERS_PATH` as shown below.
Playwright also needs its host libraries and access to the local test server
ports. Provision host dependencies separately.

```sh
npm ci
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.sdd/artifacts/browsers"
npm exec --no -- playwright install chromium
python3 -B -m unittest discover -s scripts -p 'test_loop*.py'
python3 scripts/loop.py --doctor
```

Keep logs, artifacts, npm dependencies, build output, Playwright reports, and
Python bytecode ignored by Git. Use a clean checkout on a dedicated feature
branch. Execution requires a branch other than `main` or `master`. The
controller runs reviewed project commands on the host. `--allow-network`
opts the Developer sandbox into network access. Review runs read-only.

## Spec Kit workflow

1. Run `speckit-constitution` only when project principles change.
2. Run `speckit-specify` to draft the feature specification.
3. Run `speckit-clarify` to resolve requirement and acceptance ambiguities.
4. Run `speckit-plan` to define design, integration, and verification. Review
   API contracts with their owners before any changes and follow the approved
   contracts during implementation.
5. Run `speckit-tasks` to order tasks and capture prerequisites and checks.
6. Run `speckit-analyze` to reconcile the spec, plan, and tasks.
7. Create and review the feature's Ralph profile. Select actual Figma exports
   using the [design index](docs/design/index.md). Commit the approved inputs
   and profile before starting.
8. Run Ralph with `--dry-run` and confirm the selected feature and next task.
9. Run the Ralph implementation loop. Use the individual Spec Kit planning
   skills so the bundled workflow's implementation step does not run in
   parallel with Ralph. Task IDs are scoped to the feature. Ralph assigns tasks,
   verifies work, requests read-only review, updates tasks and progress, and
   creates local task commits. The Developer reports evidence and leaves
   bookkeeping and commits to the controller. Checkpoints require a real human
   decision, including explicit approval for baseline changes.
10. Confirm the final task passed independent `npm run verify` and inspect
    status, commits, and evidence.
    The human controls any Git push.

Plan approximately 8–12 cohesive tasks for a moderately sized feature. Adjust
the count to scope and prefer vertical functional slices with concise acceptance
criteria. Agree API contracts before frontend integration. Configure focused
checks per slice, broader checks at integration milestones, and a final
integration and regression task. Where baseline adoption is required, prefer
one visual checkpoint near the end and retain any other required decisions.

## Configuration and feature discovery

[Global configuration](.sdd/config.json) uses schema v2. It pins the toolchain,
sets timeouts, iteration and retry limits, defines global verification policy
and protected baseline roots, and configures notifications. The default
`mandatory` profile runs independent `npm run verify` on each task. This runs lint, formatting,
unit tests, the build, browser tests, and visual tests in order. Ralph checks
the configured chain and requires passing test output from all three suites.
Keep the standard npm and test-runner output enabled for those checks.

Each configured feature has `specs/<slug>/ralph.json` alongside its `tasks.md`
and `progress.md`. Explicit `--feature` takes precedence, followed by an exact
branch match to the slug or a configured alias, then a unique unfinished
feature. Ambiguous selection requires an explicit slug. Inspection commands
that select a feature can fall back to a sole completed profile. Select a
completed feature explicitly or by its branch to run its completion check
without launching Codex.

For a new mature feature, run the following after Spec Kit creates its directory.

```sh
feature=003-example
cp .sdd/templates/ralph.feature.json "specs/$feature/ralph.json"
python3 scripts/loop.py --feature "$feature" --dry-run
```

Add exact branch aliases to
`branches` when needed. Put additional named checks in `verification.commands`
as argument arrays under `argv` and attach command names to local task IDs
under `verification.task_checks`. For a targeted browser test, use
`["npm", "run", "test:e2e", "--", "tests/e2e/example.spec.js"]` and declare the
same test path in `required_files`. Use only paths and task IDs that exist.
Use `verification.profile: "staged"` for a new feature with targeted slices.
Set `routine_checks` to named lint and format checks and `final_task` to the
last task ID. Put the relevant functional tests in each slice's `task_checks`.
For integration milestones, add the build and broader functional checks there.
The final task and human baseline adoption use the global mandatory chain,
plus their task-specific checks. Preliminary baseline checks can use the
explicit `candidate_checks` list. Keep the historical profiles as approved.

Use `images.default` for common references and `images.tasks` for relevant
task-specific exports under `docs/design/screens/`. A missing mapping inherits
the defaults, a populated mapping adds images in order, and an empty list opts
out for that task. Both Codex roles receive the same attachments. Use
`checkpoints` for human-required tasks with an instruction and a supported mode.
The foundation profile alone retains its historical bootstrap gate sequence.

## CLI and starting a feature

```sh
python3 scripts/loop.py --help
python3 scripts/loop.py --version
python3 scripts/loop.py --features
python3 scripts/loop.py --doctor
python3 scripts/loop.py --status
python3 scripts/loop.py --stats
python3 scripts/loop.py --approvals
python3 scripts/loop.py --feature "$feature" --dry-run
python3 scripts/loop.py --feature "$feature"
python3 scripts/loop.py --feature "$feature" --iterations 2 --max-retries 0
python3 scripts/loop.py --feature "$feature" --all --silent
python3 scripts/loop.py --feature "$feature" --allow-network
python3 scripts/loop.py --feature "$feature" --resume
```

The inspection modes above through `--dry-run` never start Codex. Dry run
validates the configuration and displays the task selection. Doctor checks
configuration and tool locations. Execution uses one task and one additional
attempt per task by default. `--iterations` accepts 1–30, `--all` attempts up
to the configured limit of 30 tasks, and `--max-retries` accepts 0–3.
Execution stops at failure or handoff. Exit codes are 0 for success, 2 for
ordinary stops or errors, 3 for a human handoff, and 130 for interruption.

## Resuming and recovering Git finalization

After a stop or Ctrl+C, inspect `git status`, the index, the working diff,
untracked files, and the attempt logs. Use `--resume` for a matching controlled
stop on the same feature, branch and worktree. Resume checks HEAD, task and
policy revisions, and the recorded worktree state. An interruption without a
trusted snapshot or an unexpected mismatch needs manual reconciliation.

Run `git rev-parse --absolute-git-dir` to locate the worktree metadata.
Its `ralph/<feature>/` directory holds active state, decisions, and any pending
`finalization.json`. If finalization fails, inspect the recorded parent and
tree, `git status`, `git diff --cached`, and the Git error before resuming.
Resolve the underlying failure and run `--feature "$feature" --resume` from
the same branch and worktree. Ralph can publish the exact prepared tree or
recognize the matching commit already published. If the journal and Git state
disagree, stop for manual reconciliation and preserve the work and evidence.
Git plumbing publishes the reviewed tree with a conditional ref update.
This path bypasses porcelain commit hooks and automatic commit signing.

## Evidence and the v1 archive

New logs are stored in `.sdd/logs/<feature>/runs/<run-id>/<task>/attempt-<n>/`.
The old flat `.sdd/logs/Txxx-*/attempt-*/` paths remain where recorded in
foundation progress. Keep the historical decision file and flat logs as local
evidence. The legacy reader still accepts the original v1 configuration in a
checkout without v2 feature profiles. The migrated foundation profile retains
the original T018 progress evidence and approved baseline paths. Statistics
begin with new controller runs.

## Human checkpoints and visual baselines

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

A `controller` checkpoint resumes the regular verification and review pipeline
after a scoped human decision.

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

### Verification coverage

Controller automatically runs configured positive suites, selected targeted browser
checks, bootstrap smoke and selected negative checks. The developer must execute
all additional task-specific checks (for example T019 negative visual tests),
measurements and process checks; reviewer inspects their evidence. It is not an
independent proof of every acceptance criterion and AI review can miss defects.
Controller Playwright invocations write reports directly into per-command
evidence directories. Archive only required evidence from Developer-side runs.
The controller records command exit codes and preserves raw structured responses
alongside any normalization record. Detailed local logs remain Git-ignored.

## Retries, statistics and notifications

Codex role logs use JSONL on stdout and a separate stderr file. Usage
exhaustion, credential rejection, CLI configuration errors, blocked prerequisites
and unknown terminal failures stop and preserve local evidence. For exhaustion,
wait for quota to become available before resuming. Confirmed rate limits and
network failures use bounded exponential backoff. Default delays are 2, 4 and 8
seconds when three retries are enabled. A reliable Retry-After beyond the cap
stops the run. Actionable Developer, validation and Reviewer failures share the
same per-task retry budget. Required infrastructure errors and human handoffs
stop for intervention. Attempt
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

## Opt-in autopilot

```sh
python3 scripts/loop.py --feature FEATURE --autopilot --all
python3 scripts/loop.py --feature FEATURE --autopilot --max-recoveries 0
```

Autopilot uses the normal task selection, iteration limits, and verification
policy. `--all` runs up to the configured iteration limit. A run without
`--autopilot` uses the existing retry and resume behavior.

By default, autopilot allows one additional ordinary Developer attempt, one
Recovery Agent invocation, and one Developer follow-up if the recovery attempt
fails with an actionable defect. `--max-retries` changes the ordinary retry
budget. `--max-recoveries` accepts 0–3 and defaults to 1. Repeated fingerprints
can skip remaining ordinary retries. The Recovery Agent receives the selected
task, a short changed-path list and the latest failure summaries, including
reviewer blockers and failed commands. Its changes go through the
same guards, independent verification and read-only review as Developer changes.

Up to three consecutive infrastructure retries cover confirmed transient Codex
network and rate-limit errors, timeouts, invalid agent output and guarded
interruptions, plus recognized verification infrastructure failures. Ralph
reuses a valid implementation result on verification or review retry. A
Reviewer retry also reuses a completed verification pass when the recorded
worktree, HEAD, task, policy and evidence hashes still match. An incomplete
verification pass runs from the start. A real defect returns to repair.
Retries use the configured backoff cap and honor a reliable Retry-After within
that cap. Counters and fingerprints persist in the task's active state across
controller restarts.

Inspect `failure.json`, the role JSONL and stderr logs, and verification logs
under `.sdd/logs/<feature>/runs/<run>/<task>/attempt-<n>/`.
`--stats` includes the recovery method, reasons, fingerprints, outcomes,
measured time and Recovery Agent tokens where Codex reports them.

### Resume and human intervention

Run the same autopilot command again from the same feature branch and worktree.
Ralph checks the recorded identity, policy, index, baselines and snapshot before
retrying. A handled Ctrl+C or SIGTERM during an agent run stops the owned command
and records the guarded snapshot. A hard kill can leave uncertain process or
checkout state, which requires inspection. An exact prepared finalization journal
can be reconciled by autopilot using the existing finalization checks.

After a maintainer commits the recorded changes and checks off the task, Ralph
can archive stale state if the clean checkout, parent commit, task checkbox,
recorded file bytes, policy and baselines match and no checkpoint or finalization
remains. The archived `archived-active-*.json` stays alongside `active.json`
under `$(git rev-parse --absolute-git-dir)/ralph/<feature>/`. Logs, statistics,
human decisions and commits keep their existing locations.

Ralph stops and uses its existing notifications when a checkpoint, external
agreement or credentials, exhausted budget or quota, or an unsafe or ambiguous
state requires attention. Use the existing `--resume --approve` or
`--resume --feedback` commands for human checkpoints. After a quota or
authentication stop, use `--autopilot --resume` only after restoring access.
For a manual baseline commit, use the existing reviewed adoption and explicit
resume procedure. Keep the active state and logs when investigating ambiguity.
