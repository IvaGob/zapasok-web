
## T001 — 2026-12-01T01:25:47+00:00

Developer: The maintainer’s scoped approval covers the published authentication contract and current task list. Both required checks passed, and the tracked working tree is clean. Ralph owns independent verification and completion.

Reviewer: The accepted Ralph checkpoint explicitly approves the published authentication contract and current task list together. The contract checks and mandatory project verification support acceptance.

Independent checks: 2 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/2573b735e53f4e509dac9a46e6d9f3c7/T001/attempt-1` (local logs)

- `python3 scripts/verify_auth_contract_evidence.py` exited 0. The published OpenAPI and validation corpus matched the recorded passing OpenAPI, JavaScript, and Java checks.
- `npm run verify` exited 0. Lint, formatting, build, 94 unit and component tests, 77 functional browser tests, and both visual comparisons passed.
- `git diff --check` exited 0, and `git status --short` returned no entries.
- Logs and exit statuses are in [t001-verification.FJj2Ru](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/2573b735e53f4e509dac9a46e6d9f3c7/T001/attempt-1/t001-verification.FJj2Ru). The `before-verify`, `before-visual`, and `after-verify` subdirectories contain archived copies of `test-results` and `playwright-report`.
- The checkout has no authentication feature progress log yet. Ralph owns that record.

Human decision: {"identity": {"feature": "002-authentication", "task": "T001", "head": "f8a91ed01d3e99087721c701bdc1237a985e3064", "branch": "refs/heads/002-authentication", "common": "/home/gobo/Документи/Projects/zapasok-web/.git", "git_dir": "/home/gobo/Документи/Projects/zapasok-web/.git", "worktree": "/home/gobo/Документи/Projects/zapasok-web", "revision": "864b3d97bda5973c1e1d494e39e670be0d360030a99e9b65a78fdd1a66ca8f5c"}, "scope": {"id": "ab395e2dc2dc401691a06392e1ca78ab", "mode": "controller", "instruction": "Review and explicitly approve the published authentication OpenAPI and current tasks.md together through this scoped checkpoint. Ralph checks the recorded OpenAPI and shared JavaScript and Java validation evidence and runs mandatory npm run verify.", "attempt": 0, "snapshot": {}}, "kind": "approval", "reason": "I approve the current published authentication contract and task list.", "recorded_at": "2026-12-01T01:22:52+00:00", "status": "accepted"}

## T002 — 2026-12-01T01:30:01+00:00

Developer: Implemented shared validation for usernames, legacy passwords, and recovery addresses. Username validation preserves Unicode 15.1.0-trimmed spelling and leaves canonical matching and uniqueness to the backend. Legacy passwords are preserved exactly. Recovery validation returns the trimmed address and derives the same local mask regardless of account existence. The controller owns task completion.

Reviewer: T002 meets its acceptance criteria. The validators preserve trimmed username and recovery-address spelling, preserve nonempty legacy passwords exactly, and derive recovery masks from the submitted address regardless of account existence. Canonical identity and uniqueness remain backend-owned.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/27fe43ac88a143a9aede50a8f58157a5/T002/attempt-1` (local logs)

- npm run test:unit -- tests/unit/authValidation.test.js exited 0 with 46 passing tests, including rejection cases for blank usernames, reserved @, invalid recovery syntax, length overflow, and IDNs.
- npm run verify exited 0 after replacing the whitespace regex control-character range with equivalent named escapes to satisfy ESLint. Lint, formatting, build, 140 unit and component tests, 77 functional browser tests, and 2 visual comparisons passed.
- node scripts/auth-contract/check.mjs docs/api/authentication-validation.json and java scripts/auth-contract/Check.java docs/api/authentication-validation.json each exited 0 with 66 passing vectors. python3 scripts/verify_auth_contract_evidence.py and git diff --check exited 0. Both approved baseline hashes matched before and after verification.
- Browser archives containing test-results and playwright-report are under .sdd/logs/002-authentication/runs/27fe43ac88a143a9aede50a8f58157a5/T002/attempt-1/verification.8EoURZ in before-test:e2e, before-test:visual, and after-project-verify. The same directory contains the passing command logs. The sibling verification.yvcxVZ directory contains the initial lint failure and passing corpus logs.
- Field ownership and validation trace to Account.username, Account.canonical username key, Account.verified recovery email, Login input.exact legacy password, Recovery admission.validated submitted address, and Recovery admission.canonical throttle key. [Authentication data model](/home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md)

## T003 — 2026-12-01T01:34:16+00:00

Developer: Implemented reset-password validation for 8–128 Unicode scalar values, pinned Unicode 15.1.0 decimal digits and whitespace, malformed Unicode, CR/LF, and exact confirmation. Accepted passwords are returned verbatim. Legacy sign-in validation remains separate. See Password change.exact new password and Password change.exact confirmation in [data-model.md](/home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md).

Reviewer: The reset-password validator meets T003 acceptance criteria. It preserves accepted input exactly, requires exact confirmation, and keeps legacy sign-in validation separate.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/cdfdd96fb1b049f499cb2125c770db30/T003/attempt-1` (local logs)

- `npm run test:unit -- tests/unit/authValidation.test.js` exited 1 before implementation as expected. After implementation and a correction to cover single-code-point fixture rows, it exited 0 with 68 passing tests. Coverage includes all 16 reset vectors, 680 pinned decimal digits, and 25 pinned whitespace code points.
- `node scripts/auth-contract/check.mjs docs/api/authentication-validation.json` and `java scripts/auth-contract/Check.java docs/api/authentication-validation.json` each exited 0 with 66 passing vectors. `python3 scripts/verify_auth_contract_evidence.py` exited 0.
- `npm run verify` exited 0. Lint, Prettier, build, 162 unit and component tests, 77 functional browser tests, and 2 visual comparisons passed. Baseline SHA-256 checks and `git diff --check` also exited 0.
- The supplied evidence directory contains `unit-before-implementation.log`, reference-check logs under `verification.BNy9Kp`, and final verification logs under `verification.M7LDV5`. Each verification directory contains copies of `test-results` and `playwright-report` under `before-e2e`, `before-visual`, and `after-verify`.
