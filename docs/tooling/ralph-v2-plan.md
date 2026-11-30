# Ralph Loop v2 technical upgrade plan

## 1. Current implementation

- [scripts/loop.py](../../scripts/loop.py) reads a single foundation profile, parses checkboxes and explicit prerequisites in document order, and launches a workspace-write Developer and a read-only Reviewer. The controller runs checks between the two sessions, updates the selected checkbox and progress, and commits locally. Commands have timeouts and process-group cleanup. The checkout lock, clean-start checks, HEAD/index checks and baseline hashes are important protections to retain.
- [.sdd/config.json](../../.sdd/config.json) combines Node/npm versions and execution limits with foundation gate, targeted-test, checkpoint and design-task mappings. The runner also embeds task-specific install, lint/format negative probes, Chromium setup, mock-isolation, visual capture, dev/preview smoke and combined-check logic.
- The [Developer prompt](../../.sdd/prompts/implement.md) asks for exact task verification and evidence. The [Reviewer prompt](../../.sdd/prompts/review.md) requires a read-only inspection of the diff, untracked files and independent evidence. [AGENTS.md](../../AGENTS.md) assigns completion bookkeeping and commits to the controller and baseline adoption to the human.
- The [foundation task list](../../specs/001-frontend-foundation/tasks.md) is complete at 26/26. Its [progress log](../../specs/001-frontend-foundation/progress.md#t018--human-visual-baseline-approval) records the human decision, environment, comparisons and hashes for both approved baselines. The current [package scripts](../../package.json) include the strict combined gate and a separate candidate capture command.
- Local attempt directories show repeated attempts and archived check/browser evidence. A filtered inspection found usage-limit diagnostics in Developer logs. Such lines document the diagnostic, and repeated lines can come from one invocation. The plan uses terminal evidence to classify an invocation. Raw logs are omitted.
- The loop has a fallback from `paplay` to `aplay`; [scripts/notifications.py](../../scripts/notifications.py) has a separate completion helper with player selection by availability. Six WAV assets are already present. The seven existing tests cover parser ordering and prerequisites, protected paths, stop sound routing and audio fallback. All seven passed during inspection using the command in [README-SDD.md](../../README-SDD.md).

## 2. Architectural limitations

- `--feature` accepts only the configured foundation slug. Logs, active state and decisions share one namespace. Dirty resume matches only task ID and HEAD. A second feature can reuse a task ID, and switching branches at the same commit can leave a match.
- Mandatory checks for a mature project depend on historical task IDs. The controller runs both individual gates and the combined script once it activates. Missing Figma paths are silently ignored, and every design task gets the same design-system image. The [design index](../design/index.md) calls for relevant screen references.
- Generic failures share one immediate retry path. The controller lacks durable attempt timing, classified outcomes and usage accounting. Human prompts triggered by reported stops accept scoped decisions on resume, while configured human tasks stop before decision handling and use a separate manual completion path.
- Commit staging uses the collected working-tree changes. Protection checks and review reduce risk, but a resume record lacks reviewed-diff identity and a failed commit may leave a changed index and bookkeeping. Recovery needs an explicit transaction record.

## 3. Proposed architecture

**Essential release scope.** Feature selection and migration, independent gates, Figma selection, failure handling, human checkpoints, Git isolation, persistent statistics, and compatibility for all six existing sounds. Keep Python 3.10+ and the standard library.

Keep `scripts/loop.py` as the entry point and orchestrator. Extract configuration/selection, subprocess and Codex outcomes, verification, and execution state/Git finalization as each has distinct tests or a clear responsibility. The existing notification module can own delivery while preserving its helper entry point. Keep the task parser and progress formatting simple. Preserve the imports exercised by the existing tests or move their patch targets with the implementation while preserving all seven assertions and behaviors.

Discover configured features from immediate `specs/<slug>/ralph.json` files. Resolve an explicit `--feature` first, then an exact branch match to a slug or configured alias, then a unique unfinished configured feature. Match branches case-sensitively, with no substring or prefix guesses. Reject duplicate branch ownership and list candidates when selection is ambiguous or absent. For read-only commands, a sole configured completed feature is an unambiguous fallback. A completed feature selected explicitly or by its branch reports completion; the controller never moves on to another spec in the same invocation. Keep execution restrictions on detached HEAD and main/master.

Use `.sdd/logs/<feature>/runs/<run-id>/<task>/attempt-<n>/` for fresh logs and reports. Keep authoritative `active.json`, `human-decisions.json` and `finalization.json` in the protected per-worktree Git directory under `ralph/<feature>/`. Keeping them in Git metadata prevents ordinary agent workspace writes from supplying a decision or an already-reviewed tree. Keep future statistics with the feature logs. Give runs collision-resistant IDs. Store the common Git directory and worktree identity in state. Serialize writers with a repository-wide lock shared by linked worktrees, using a controller-owned path in the common Git directory. Keep ignored artifacts and caches separate from tracked inputs. Resolve the feature under the lock again before mutation. A failed dirty run in another feature cannot authorize work on the current feature.

Normal flow is preflight → Developer → Git and baseline guard → controller verification → guard → Reviewer → guard and exact reviewed-diff comparison → controller bookkeeping and local commit → statistics and notifications. Re-run verification and review after any repair or human-driven code change. Keep raw generated output local, use stable error codes in notifications and statistics, and exclude credentials, environment dumps and free-form logs from summaries by default.

## 4. Configuration schemas

Use versioned JSON objects with strict types, bounded positive timeouts, duplicate-key rejection, unknown-key diagnostics and clear errors for missing references. Validate all task IDs against that feature's task document. Repo-relative config and artifact paths must resolve under their allowed roots. Load execution policy from reviewed, tracked configuration, and guard it against edits during a run.

Example global `.sdd/config.json` for the mature project:

```json
{
  "schema_version": 2,
  "toolchain": {"node": "v24.15.0", "npm": "11.12.1"},
  "execution": {
    "codex_timeout_seconds": 1800,
    "command_timeout_seconds": 900,
    "default_iterations": 1,
    "max_iterations": 30,
    "default_max_retries": 1,
    "backoff_initial_seconds": 2,
    "backoff_cap_seconds": 30
  },
  "verification": {
    "mandatory": ["project-verify"],
    "commands": {
      "project-verify": {
        "argv": ["npm", "run", "verify"],
        "npm_chain": ["lint", "format:check", "test:unit", "build", "test:e2e", "test:visual"]
      },
      "functional-e2e": {"argv": ["npm", "run", "test:e2e"]}
    },
    "baseline_roots": ["tests/visual/baselines"]
  },
  "notifications": {"audio": true, "desktop": false}
}
```

Example `specs/<feature>/ralph.json` for an illustrative mature feature. Task IDs and test paths must exist in the actual feature when used.

```json
{
  "schema_version": 2,
  "branches": ["feature/example"],
  "verification": {
    "profile": "mandatory",
    "commands": {
      "route-tests": {
        "argv": ["npm", "run", "test:e2e", "--", "tests/e2e/routes.spec.js"],
        "required_files": ["tests/e2e/routes.spec.js"]
      }
    },
    "bootstrap_gates": [],
    "task_checks": {"T004": ["route-tests"]}
  },
  "images": {
    "default": ["docs/design/screens/00_styli_ta_komponenty 1.png"],
    "tasks": {"T004": ["docs/design/screens/d02_sklad 1.png"], "T005": []}
  },
  "checkpoints": {
    "T008": {"mode": "controller", "instruction": "Review the feature evidence."}
  }
}
```

- `branches` adds exact aliases to the implicit slug match. Default feature files are `tasks.md` and `progress.md` alongside the profile. Optional collections default to empty; mature verification defaults to the global mandatory profile. Disallow feature command IDs that shadow global commands.
- Bootstrap entries are ordered objects with `id`, `enable_at_task` and nonempty `checks` of command IDs. Provide a reviewed global allowlist for bootstrap profiles, initially foundation only. Bootstrap check execution starts on the activating task and remains required thereafter. Log only not-yet-activated gates as pending, with their activation tasks. Represent the combined check as an ordered gate with explicit `supersedes` entries validated against the `npm_chain`. Use `after_gates` for tasks that need to run probes after the build or combined gate. A mature feature must run the global mandatory set on every attempt eligible for verification. Task checks add coverage and cannot remove required gates. Run checks in deterministic order and fail fast.
- Command entries are argument arrays executed with `shell=False` from the repo root, with finite timeouts, explicit environment overrides when needed, and per-check logs. Command entries can declare `required_files`, `absent`, `png_artifacts`, `stdin`, `expected_failure`, and approved environment keys. The owned-server check takes a `smoke` object with a `script` and `port`. An expected-negative probe must establish its intended failure and reject launcher errors or timeouts. Allow no inline shell programs or command interpolation from generated text. Markdown remains acceptance/evidence input. The controller runs trusted project scripts on the host, so gate definitions, script changes and test weakening remain review concerns. Missing scripts, baseline files, missing targets, zero-test and skipped-required outcomes fail with actionable diagnostics. Keep candidate capture separate from verification and archive reports per check.
- Image paths are exact repo-relative files under `docs/design/screens/`. Reject absolute paths, traversal components, symlink escapes, nonregular files, missing files and unsupported image types before launching either role. Use ordered de-duplication. Missing task mapping inherits defaults, a nonempty mapping adds task-specific images, and an empty mapping opts out. Reserve defaults for references common to the feature, such as the design system. Pass the same ordered `--image` args to both roles. Validate resolved paths again before launch and preserve the guarded design tree.
- Checkpoint modes are `controller` for a human decision followed by ordinary completion and `manual_baseline` for human adoption and a manual commit. Both require a nonempty instruction; the latter also declares candidate evidence, allowed baseline paths, required approval evidence and verification checks. Treat a human-required marker in the task list without matching configuration as a preflight error with guidance to configure the checkpoint. Keep the marker parser for existing documents.

## 5. Migration strategy

1. Add a pure v1-to-v2 conversion of the existing config and a legacy reader for the transition. Keep a compatibility fixture of the old config. Validate the generated files before enabling v2 execution and reject mixed or partial migration. Re-running conversion must produce identical configuration or report a conflict with existing edits.
2. Move the foundation gate mapping and order, activation points, targeted browser tests, static design-task mapping and T018 human policy into the foundation profile. Capture current check phases as data and preserve the concrete behavior in fixtures. Include T001/T020/T021 locked install and package listing, T001/T020 smoke, T025 install and runner probe, T002 negative checks, T013 override build and worker check, and T017 candidate validation and hashes. Preserve the existing split between independent probes and developer/reviewer acceptance evidence, including T022 smoke/evidence and the T019 negative cases. Document that split without silently dropping checks.
3. Keep foundation image defaults empty and map the existing design-system image only to its configured design tasks. Move T018 requirements into the manual baseline checkpoint. Validate existing historical evidence and hashes read-only against its recorded adoption and Git history. Preserve the original tasks, progress, baselines and commit history byte-for-byte.
4. Keep historical flat logs in place, since committed progress links to those paths. Expose them as a read-only foundation archive. Start v2 stats at cutover. Preserve legacy decisions and active state as evidence and do not promote unmatched or unverifiable records. Require a clean cutover with no live v1 process or unresolved dirty/staged execution; recover such a run with its original controller before switching. Never guess a dirty state's feature or reviewed diff.
5. Validate the migrated 26/26 status and dry run without launching Codex or writing logs. Update tooling documentation at implementation time with profile examples, checkpoint recovery and v1 archive paths.

## 6. CLI and human decisions

Keep the existing `python3 scripts/loop.py` entry point, `--iterations` (1–30), `--all` (up to 30), `--max-retries` (0–3 additional attempts), `--status`, `--dry-run`, `--silent`, `--allow-network`, and `--resume`. The default remains one task with one additional attempt. Network opt-in applies to the Developer sandbox only. Read-only commands must not run Codex, stage files or send notifications. Provide read-only `--features`, `--version`, and `--doctor` during the configuration transition. Doctor reports configuration and tool locations without launching Codex or installing anything. In step 7, add read-only `--approvals [--feature <slug>]` for the selected feature’s recorded decisions. Add `--stats [--feature <slug>]` as a read-only mode using the same feature resolution and report why selection is needed when ambiguous. Preserve exit 0 for success, 2 for ordinary stops/failures or argument errors, 3 for human handoff, and 130 for interruption. Tactical recovery details go in the status text and recorded outcome.

Preserve `--feature <slug> --resume --approve <task> --reason "…"` and the corresponding `--feedback` form. Explicit feature selection remains optional when resolution is unique. Keep decision forms mutually exclusive, reason mandatory and scope restricted to one task. Record the decision kind, reason, timestamp and the exact checkpoint evidence it addresses. Reject decisions for a different feature, task, checkout, branch, HEAD, task/config revision or checkpoint payload. Approval allows the selected work to proceed through independent verification and review. Feedback starts a repair with scoped context. Advisory decisions following an agent's approval stop remain part of the same record.

For a controller checkpoint, write a stop record before returning 3, even if the checkout is clean. Enter the standard pipeline after a matching decision. For baseline adoption, first verify and review candidate evidence, record candidate hashes, then stop. The human alone adopts the approved bytes, records the decision and makes the manual commit. Where a new manual checkpoint changes baselines, run independent read-only checks and Reviewer on the exact proposed change before human completion, then validate on resume that the human commit matches the reviewed paths/hashes and evidence before unlocking dependent work. An explicit approval can authorize review of candidate/adoption evidence but cannot stage or copy baseline files. The foundation's existing T018 stays completed under its recorded historical procedure.

On failure, record starting HEAD, branch, worktree, feature, next task, task/config digests, phase and attempt ID atomically. Record a worktree fingerprint at controlled stops, including untracked file contents and types. Resume rejects mismatched fingerprints by default. If manual repair is supported, require explicit scoped feedback on the matching stop and treat the resulting diff as a fresh verification/review candidate. An interrupted process lacking a trustworthy stop snapshot needs manual reconciliation before resume. Starting with an unrelated dirty tree or staged files is a hard stop.

Before committing, compare the actual diff to the verified/reviewed snapshot, recheck HEAD and index, and limit staging to that exact path set plus controller-authored task/progress edits. Reject protected paths, cross-feature edits, unexpected file types and changes made after review. Verify that the staged tree matches the intended commit and that the commit has the expected parent/tree. Keep a pre-finalization journal with the intended changes. Build the exact tree in a temporary index, stage it under the real index lock, and publish with a compare-and-swap branch update. Using Git plumbing for an exact tree bypasses porcelain commit hooks and automatic commit signing. On staging, hook, commit or post-commit failure, preserve evidence and stop for reconciliation. On restart, use the recorded parent and expected tree to recognize an already-created commit and avoid duplicate bookkeeping or commits. Never automatically reset or discard changes. Filesystem and Git checks are guardrails for a trusted checkout; run a single controller per repo and keep other writers out during finalization.

## 7. Failures, notifications and statistics

Classify subprocess exits with phase, terminal diagnostic and evidence path. Prefer explicitly reported structured Codex diagnostics where supported by the installed CLI; verify the event format during implementation. On older output, use tested terminal signatures from the CLI, ignoring agent prose, quoted examples and nonterminal reconnect messages. Keep ambiguous diagnostics as `unknown` with the exit status and local log pointer.

| Outcome | Required signal | Action |
| --- | --- | --- |
| Usage exhaustion | Explicit usage/quota exhaustion diagnostic | Stop immediately and preserve state |
| Rate limit | Confirmed transient throttling, with no confirmed quota exhaustion | Retry within budget |
| Authentication | Explicit credential/session rejection from Codex | Stop immediately |
| Network | Terminal known transport error, such as connection reset or DNS failure | Retry within budget |
| CLI configuration | Missing executable, invalid option/config/schema invocation or incompatible CLI | Stop with configuration diagnostic |
| Implementation failure | Developer FAIL or missing/invalid result after a successful transport | Bounded repair attempt with evidence |
| Validation failure | Independent check fails, times out, or has missing required evidence | Bounded repair if actionable; stop on required infrastructure/configuration errors |
| Review failure | Reviewer FAIL or invalid review result after successful transport | Bounded repair followed by verification and review |
| Human approval | Configured checkpoint or valid NEEDS_APPROVAL result | Persist a scoped stop and return 3 |
| Blocked | Valid BLOCKED result or explicit unmet prerequisite | Stop and record the blocker |
| Unknown | Unrecognized terminal error | Stop and preserve original failure evidence |

Use one per-task retry budget per CLI invocation shared across repair and transient retries. Persist the attempt sequence across resumes. For confirmed transient errors use exponential delays of 2, 4 and 8 seconds at default settings with three retries enabled, capped by policy. Honor a reliably reported Retry-After within the cap; stop with the reported wait if it exceeds the cap. Retrying a Reviewer transport failure may reuse verification only while its snapshot and guards still match. Retrying a Developer after partial edits requires passing the guards and a fresh session with the prior attempt context. Unknown errors and deliberate human stops do not trigger automatic retries.

Preserve the six WAV files and existing event names: `task-complete`, `feature-complete`, `needs-approval`, `task-failed`, `retry`, and `blocked`. Preserve the audio fallback and completion routing. Commission four additional original RPG-style WAV assets. Add optional event assets `usage-exhausted.wav` for confirmed exhaustion, `network-error.wav` for terminal network failure, `loop-start.wav` on a fresh run and `loop-resume.wav` on validated resume. Use existing failure audio as a fallback for missing error assets. Optional Ubuntu desktop delivery uses a bounded `notify-send` subprocess with feature/task and a short sanitized status. `--silent` suppresses audio and desktop while preserving console diagnostics and evidence. Missing players, missing assets, timeouts and nonzero exits cannot change the run outcome.

Store statistics with stdlib SQLite in each feature's ignored directory. Use a schema version, transactional updates and unique run/attempt IDs. Persist attempt start and phase boundaries so an interrupted record remains identifiable, and reconcile commit state from the finalization journal. Record feature, task, run ID, attempt number, Developer/verification/Reviewer and total elapsed seconds, retry count, human-stop count and completion status, and the commit hash when available. Measure durations with monotonic time and use UTC timestamps for chronology. Total active time includes retry delays where incurred, excludes time waiting between invocations, and interrupted measurements can be null. Human stops before a session have an event linked to the task with no fabricated attempt durations. Store explicit Codex token fields per role invocation and aggregate only reported data with coverage counts. Use null or “unavailable” for missing usage. `--stats` shows per-feature totals and attempt rows, including outcomes, durations, retries, human stops and commits.

## 8. Testing strategy

Run the existing seven unit tests and extend standard-library `unittest` coverage. Use table-driven fixtures for configuration validation and migration, selection, verification plans, image resolution, classifier precedence and retry scheduling with a fake clock. Test notification routing and best-effort failures by replacing subprocess calls.

Use temporary Git repositories, real local commits and fake executables ahead of the real binaries in PATH. Fake Codex should record argv and role, emit controlled diagnostics or structured results, optionally modify fixture files and simulate failed launch, partial mutation or timeout. Fake quality gates should record invocation order, return controlled results and assert the environment. Use no real Codex request, browser installation, desktop notification or network access in automated tests.

For step 7, add explicit regression tests for intentional visual baseline evolution through a human checkpoint. Test a matching and a mismatched human adoption commit and confirm that automated runs preserve baseline bytes and still require independent verification and review. Exercise same-ID tasks across two features, unique and ambiguous selection, matching and stale approval, clean and dirty resume, changed HEAD/index/branch/config, required missing or red gates, both-role image args, traversal and symlink rejection, baseline integrity, and review rejection. Inject failures at staging and commit, and test controller recovery after a successful commit with unfinished local bookkeeping. Confirm the exact staged set, correct parent and feature-local bookkeeping. Reopen statistics across invocations and test deduplication, interrupted attempts, stop counts, known token usage and missing usage. Test legacy migration with preserved task, progress, log and baseline hashes.

## 9. Dependency-ordered implementation tasks

| Step | Scope | Depends on |
| --- | --- | --- |
| 1 | Capture v1 behavior with fixtures and build the temp-repo/fake-process harness. | — |
| 2 | Implement versioned configuration, strict validation, feature selection and the migration converter. | 1 |
| 3 | Introduce feature-local state and evidence, common Git locking, guarded resume and isolated commit finalization. | 2 |
| 4 | Move verification scheduling to the profiles, preserve foundation probes, and enforce mature mandatory gates. | 2, 3 |
| 5 | Implement configured Figma image resolution for both roles. | 2, 3 |
| 6 | Add typed subprocess/agent outcomes, bounded retries and stop routing. | 3, 4 |
| 7 | Implement scoped decisions, read-only approval inspection, and both checkpoint modes. Test intentional human baseline evolution and resume validation. | 3, 4, 5, 6 |
| 8 | Persist statistics and add the read-only CLI report. | 3, 6, 7 |
| 9 | Consolidate delivery while preserving six sounds and silent mode. | 6, 7 |
| 10 | Run compatibility and integration tests, cut over foundation config, and update the tooling runbook. | 4–9 |

**Optional enhancements after the essential release.** Add the four new audio assets and opt-in `notify-send` after step 9. Wire the corresponding event names and test fallback in the essential notification change. Desktop availability and custom audio asset sourcing are independent of feature readiness.

## 10. Measurable acceptance criteria

- Foundation status is 26/26 before and after migration. Tasks, progress, approved baselines and historical log links retain their original contents or targets. All seven current tests continue to pass.
- A two-feature fixture can execute and report two instances of the same task ID without sharing state, decisions, attempt logs, stats or task bookkeeping. Exact branch and unique unfinished selection work. Ambiguity exits before any subprocess, mutation or decision write other than read-only Git inspection.
- A mature task commit has a passing independent `npm run verify`, its configured targeted checks and a passing Reviewer result for the committed task diff. Missing or failed required checks, adverse review, and invalid or stale human decisions yield zero new commits. A bootstrap fixture logs pending gates before activation and runs them on and after activation.
- Both Codex roles receive exactly the expected ordered images for default, additive and opted-out cases. Missing images and traversal or symlink escapes fail before either subprocess starts.
- Exhaustion and authentication fixtures make one Codex invocation and schedule zero retries. A transient fixture with a budget of three retries schedules no more than three delays with the configured exponential sequence. A bare or ambiguous error remains unknown. Human approval preserves the verification and review requirements.
- Git fixtures prove rejection of stale HEAD, changed index, foreign dirty work, altered protected paths and post-review mutations. A simulated interruption after a local commit does not duplicate it. Neither automated sessions nor the controller adopt baselines.
- Existing sound assets are byte-identical. Stubbed notification failures leave task outcomes intact, and `--silent` produces zero notification subprocesses. If optional delivery is implemented, each new sound event and desktop failure path has a fixture.
- Stats persist across invocations and include measured phase durations, retries, human stops, status and available commit hashes. Missing token usage remains unavailable. All automated scenarios complete offline with fake Codex.
- The upgrade uses the Python standard library and preserves the CLI entry point. It leaves React application files, design exports, diagrams, API contracts and completed foundation artifacts untouched. No remote push is part of the workflow.


## Implementation record for steps 1–5

| Step | Result | Controller suite after the step |
| --- | --- | --- |
| 1 | Preserved the seven original tests and added offline v1 regression coverage in temporary Git repositories. | 10 passed |
| 2 | Added strict v2 validation and selection, the pure migration converter, the live v1 adapter, and the three read-only CLI commands. | 15 passed |
| 3 | Added feature-local state, cross-worktree locking, reviewed-diff checks and recoverable Git finalization. | 20 passed |
| 4 | Moved foundation verification into the generated profile and enabled independent verification for mature profiles. | 25 passed |
| 5 | Added image validation and deterministic attachments for both roles. Additional safety regression tests covered shared locking, stale state and historical human evidence. | 31 passed |

The repository still uses its v1 configuration file. Step 10 owns the on-disk migration. Steps 6–9 own classified retries, the full human checkpoint workflow and approval listing, statistics, and notification changes.

## Implementation record for steps 6–9

| Step | Result | Controller suite after the step |
| --- | --- | --- |
| 6 | Added typed terminal outcomes, phase-specific repair, bounded transient backoff, and durable attempt numbering. Inspected Codex 0.172.0 locally with help and an invalid-option probe. | 34 passed |
| 7 | Added scoped decision history, guarded controller and advisory handoffs, and two-pass verification and review for human baseline adoption. | 41 passed |
| 8 | Added feature-local SQLite attempt, phase, decision-stop and token records, read-only reporting, and journal-based completion reconciliation. | 45 passed |
| 9 | Consolidated audio and desktop delivery, added four synthesized WAVs, and verified silent mode and best-effort failure routing. The cross-step suite also exercises the full transient retry budget and a baseline adoption with distinct preliminary checks. | 53 passed |

The phase 2 suite ran offline with fake Codex and notification subprocesses.
Read-only CLI checks reported foundation at 26/26, showed the recorded T018
approval, and reported no historical statistics. Byte comparisons against
HEAD confirmed the six existing sounds, the v1 configuration, foundation
tasks and progress, and approved baseline PNGs.
