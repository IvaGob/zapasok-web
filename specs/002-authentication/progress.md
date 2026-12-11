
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

## T004 — 2026-12-06T20:51:09+00:00

Developer: JSON rounding could make fractional retry durations appear valid. The first repair depended on reviver source text, so browsers without it discarded valid Problem Details metadata. The revised parser validates the original numeric tokens before rounding and preserves recognized error codes, Ukrainian field feedback, and the approved Retry-After precedence and recovery fallback.

Reviewer: T004 meets the approved API client acceptance criteria. The review made no file changes.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/a6b359d56f8747f2aab563744d6dc668/T004/attempt-3` (local logs)

- Three MSW regression cases failed before the repair with a simulated two-argument JSON reviver and passed afterward. They cover the HTTP 401 code, HTTP 422 field feedback, and HTTP 429 body-only retry timing.
- Raw JSON tests cover fractions that round to integers, exact exponent values, escaped property names, and property-like text inside strings. The existing cancellation and sensitive-payload tests also passed.
- npm run verify exited 0. Lint, formatting, and build passed, along with 251 unit and component tests, 77 Playwright end-to-end tests, and 2 visual comparisons.
- git diff --check passed, both approved visual baseline hashes matched, and the working-tree diff was limited to the four T004 files.

## T005 — 2026-12-06T21:11:22+00:00

Developer: Repaired both attempt 3 findings. Logout and password reset reject a 204 that advertises a nonempty body. MSW now verifies the session cookie on discovery and logout and returns `401 SESSION_REQUIRED` when it is absent. The Node test transport simulates browser cookie attachment. Task completion remains with the controller.

Reviewer: T005 meets the approved endpoint and response-adapter acceptance criteria. The review was read-only and made no file changes.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/672f2bce553b46e4bd489dfc69f08812/T005/attempt-4` (local logs)

- `timeout 90s npm run test:unit -- tests/unit/authEndpoints.http.test.js` exited 1 before the fix with exactly the two expected 204 regression failures. The same command exited 0 after the fix with all 103 tests passing. See `negative.log` and `focused.log`.
- `timeout 360s npm run verify` exited 0 with the evidence archival wrapper. Lint, formatting, build, 354 unit and component tests, 77 end-to-end tests, and two visual comparisons passed. See `verify.log`.
- `git diff --check HEAD` exited 0. `sha256sum -c` against the attempt 2 baseline manifest verified both approved PNGs. See `baselines.log`.
- Logs and browser artifacts are in [.sdd T005 attempt 4](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/672f2bce553b46e4bd489dfc69f08812/T005/attempt-4). Both `test-results` and `playwright-report` were copied into `before-negative`, `before-focused`, `before-verify`, `before-test-e2e`, `before-test-visual`, and `after-verify`.
- The adapters cite [data-model.md](specs/002-authentication/data-model.md) for Account.role, Authenticated account.username and role, Session.account and expiresAt, Recovery verification.masked account hint, and Recovery admission.backend receipt and retry interval.

## T006 — 2026-12-06T21:23:37+00:00

Developer: Each authentication endpoint wrapper created its own CSRF generation, causing duplicate acquisitions and leaving other wrappers with stale proof after identity changes. The API client now binds the endpoint methods once and shares their in-memory proof and generation across its wrappers. Regression tests verify concurrent acquisition, renewal on the next POST after an identity change, and isolation between separate clients.

Reviewer: The implementation meets T006 acceptance. Endpoint wrappers over the same client share one credentialed acquisition per CSRF generation, keep proof in memory, and renew it on the next protected operation after an identity change. Only a validated pre-mutation CSRF rejection permits one replay.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/0bbd10c4c98944aabca9a4db56cc7c14/T006/attempt-3` (local logs)

- Before the fix, six strengthened regression checks failed. After the fix, all 242 focused tests passed.
- `npm run verify` exited 0. Lint, formatting, production build, 381 unit and component tests, 77 end-to-end tests, and two visual comparisons passed.
- `git diff --check HEAD` passed, and both approved visual baseline checksums matched.
- The shared state implements the server-issued anonymous or session-bound expectation, short-lived frontend memory value, and generation described in the [CSRF context](specs/002-authentication/data-model.md#L10).

## T007 — 2026-12-06T21:33:57+00:00

Developer: Fixed both review findings. The mock rejects unsupported account roles during setup. Recovery admission and link verification now run through the shared MSW auth adapter, where tests verify CSRF enforcement and expiry at the original 30-minute idle deadline. Recovery responses remain synthetic. Task completion remains with the controller.

Reviewer: The session scenario core, MSW adapters, and HTTP tests satisfy T007. The changes are confined to the four selected files and keep authentication authority in the mock harness.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/aef71aecbbfa43afaa3f400e8865bbd0/T007/attempt-2` (local logs)

- `timeout 90s npm run test:unit -- tests/unit/authSessionMocks.test.js` exited 0 with 44 tests passing. Expected-negative cases covered unsupported roles, invalid credentials, CSRF rejection, forbidden access, expired and revoked sessions, and service and network failures. The injected clock checked one millisecond before and exactly at the idle and absolute expiry boundaries.
- `timeout 360s npm run verify` exited 0. Lint, format, build, 425 unit and component tests, 77 Playwright end-to-end tests, and 2 visual comparisons passed.
- `git diff --check HEAD` exited 0. `sha256sum -c` against the pre-run manifest exited 0 for both approved shell baselines.
- Command logs and exit statuses are in [.sdd T007 attempt 2 evidence](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/aef71aecbbfa43afaa3f400e8865bbd0/T007/attempt-2/verification-20261206T213128Z). Both `test-results` and `playwright-report` were archived under `before-focused`, `before-verify`, `before-test-e2e`, `before-test-visual`, and `after-verify`.
- The scenario cites the account ID and credential version, and the session identifier, account reference, credential version, timestamps, and expiry policy. [Authentication data model](/home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md)

## T008 — 2026-12-07T01:24:20+00:00

Developer: Scoped the development MSW bridge cookies for partition, session, and CSRF state to each Vite origin. The new regression test confirms that Owner and Employee sessions survive reload independently in one browser context and that logging out on either origin preserves the other session.

Reviewer: The implementation meets T008’s acceptance criteria. The mock worker registers the session handlers before React renders, and the development store preserves session state across reloads without restoring revoked or expired sessions. Both production previews remain free of mock authentication.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/9897eb7730dc41f793f5f37aff213a85/T008/attempt-5` (local logs)

- `CI=1 timeout 190s npx --no-install playwright test --project=dev tests/e2e/mock-mode.spec.js -g 'owner and employee origins'` reproduced the bug before the fix. It exited 1 when Owner discovery returned 401 SESSION_REQUIRED after the Employee origin opened.
- `CI=1 timeout 210s npx --no-install playwright test --project=dev --project=preview --project=preview-development-override tests/e2e/mock-mode.spec.js tests/e2e/production-isolation.spec.js` exited 0 with 12 passes. Coverage included worker startup order, disabled mock flags, rejected credentials and CSRF, logout and expiry across reload, partition isolation, and both production previews.
- `CI=1 timeout 360s npm run verify` ran with an evidence-archiving script shell and exited 0. Lint, formatting, build, 426 unit and component tests, 81 functional browser tests, and 2 visual comparisons passed.
- `git diff --check` and `sha256sum -c` against the recorded approved baseline hashes exited 0. The accessibility checks recorded 82 contrast observations with a minimum of 5.105308:1, and 45 measured controls with a minimum width of 57 px and height of 44 px.
- Logs and browser artifacts are in [attempt-5](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/9897eb7730dc41f793f5f37aff213a85/T008/attempt-5). `before-focused` contains the reproduced failure screenshots, `before-e2e` contains the focused run, `before-visual` contains the full functional run, and `after-verify` contains the visual run.

## T009 — 2026-12-07T01:41:29+00:00

Developer: Repaired single-flight session discovery. It bypasses the browser HTTP cache and requires Cache-Control: no-store before accepting an authenticated account. Browser regressions confirm that both missing and cacheable headers keep the protected route closed until a valid retry succeeds. The controller owns task completion.

Reviewer: Single-flight discovery controls protected access and satisfies the T009 acceptance criteria. This read-only review used the controller’s executed test results.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/5d210fbfc6d3412ba882972cd4c016b2/T009/attempt-4` (local logs)

- `npm run test:unit -- tests/unit/authEndpoints.http.test.js -t 'rejects discovery success'` exited 1 before the fix as expected. Both malformed cache policies incorrectly admitted the Owner response. See `cache-regression-before.log` in the evidence directory.
- `npm run verify` exited 0. Lint, formatting, build, 435 unit and component tests, 86 browser tests across development and both preview builds, and both exact shell comparisons passed. See [verify.log](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5d210fbfc6d3412ba882972cd4c016b2/T009/attempt-4/verify.log>).
- `npm run test:unit`, `npm run lint`, `npm run format:check`, and `git diff --check` passed again on the final files. `sha256sum -c` confirmed both approved baseline hashes.
- At 1440×900 and 390×844, the retry target measured 178×44 CSS pixels. Retry text contrast measured 6.88:1 and failure text contrast measured 15.72:1. Both keyboard retry checks passed.
- Archived `test-results` and `playwright-report` under `before-functional`, `before-visual`, and `after-verify` in the [attempt-4 evidence directory](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5d210fbfc6d3412ba882972cd4c016b2/T009/attempt-4>).
- Discovery publishes the validated account only in the authenticated phase. [Frontend identity.phase and Frontend identity.validated account](</home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md>).

## T010 — 2026-12-07T01:49:13+00:00

Developer: AuthProvider revalidates the session after a persisted pageshow on public and protected routes. Protected content stays hidden until discovery resolves, and ordinary Back keeps the current session. Generation changes abort obsolete protected requests while preserving caller cancellation. A current protected 401 clears access, public 401s stay local, and 403 preserves identity. The controller owns task completion.

Reviewer: T010 meets the selected acceptance criteria. A current-generation protected 401 clears access, public 401s stay local, and 403 preserves identity. Persisted pageshow triggers session revalidation on public and protected routes, with the guard withholding protected content until discovery resolves. Ordinary Back behavior is preserved.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/3369c729ac4a428ebb84437dbd42f717/T010/attempt-2` (local logs)

- `timeout 90s npm run test:unit -- tests/component/AuthProvider.test.jsx tests/component/UnauthorizedRouting.test.jsx` exited 1 before the repair with the three expected regression failures. After the repair it exited 0 with all 21 tests passing. Restoration was tested with synthetic persisted `pageshow` events. See `repair-negative.log` and `focused.log`.
- `timeout 360s npm run verify` exited 0. Lint, formatting, build, 442 unit and component tests, 86 end-to-end tests, and both read-only visual comparisons passed. Browser checks covered all 39 route and session combinations. Across 66 contrast observations and 47 measured controls, the minimum contrast was 5.56:1 and the minimum width and height were 57 and 44 CSS pixels. See `verify.log`.
- `git diff --check HEAD` exited 0. `sha256sum -c` against the attempt 1 baseline manifest verified both approved PNGs before and after the run.
- Logs and copies of `test-results` and `playwright-report` are in the [attempt 2 evidence directory](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/3369c729ac4a428ebb84437dbd42f717/T010/attempt-2>). The archives are `before-negative`, `before-focused`, `before-verify`, `before-visual`, and `after-verify`.
- Request cancellation and stale-result checks follow Frontend identity’s monotonically advancing generation. [Authentication data model](</home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md:9>)

## T011 — 2026-12-07T02:06:00+00:00

Developer: Sign-in now requires `Cache-Control: no-store` before the provider adopts the returned identity. A missing or incorrect header preserves the current role, and a valid retry can establish the new session. The provider continues to reconcile confirmed mutations after a view detaches.

Reviewer: T011 meets the provider acceptance criteria. Session mutations are serialized, confirmed outcomes reconcile identity and CSRF, and ambiguous logout failures preserve the last authoritative identity and allow retry. Stale reads and detached views are covered by regression tests.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/2edfb3da17a14959898688ac505a5388/T011/attempt-4` (local logs)

- `timeout 90s npm run test:unit -- tests/component/AuthProvider.test.jsx -t 'sign-in cache policy'` exited 1 before the repair. Both expected-negative cases reproduced the defect. See `login-cache-negative.log`.
- `timeout 90s npm run test:unit -- tests/component/AuthProvider.test.jsx tests/unit/authEndpoints.http.test.js tests/component/UnauthorizedRouting.test.jsx` exited 0 with 179 tests passing. See `focused.log`.
- `timeout --kill-after=10s 360s npm run verify` exited 0. Lint, formatting, the build, 464 unit and component tests, 86 browser tests, and both read-only visual comparisons passed. See `verify.log`.
- Browser measurements recorded a minimum shell contrast of 5.56:1 and minimum control dimensions of 57 × 44 CSS pixels. The discovery retry measured 178 × 44 CSS pixels at both viewports. See `measurements.log`.
- Logs and browser artifacts are under `.sdd/logs/002-authentication/runs/2edfb3da17a14959898688ac505a5388/T011/attempt-4`. The exact verification archives contain both `test-results` and `playwright-report` in `exact-verify-before-e2e`, `exact-verify-before-visual`, and `exact-verify-after`.
- `git diff --check HEAD` exited 0, and `sha256sum -c` verified both approved shell baselines.
- Provider coverage follows the one-active-session-changing-operation invariant. [Frontend identity data model](</home/gobo/Документи/Projects/zapasok-web/specs/002-authentication/data-model.md:9>)

## T012 — 2026-12-09T00:33:35+00:00

Developer: T012 attempt-3: attempt-1 implementation preserved intact — no proven code gap found (prior controller failures were review UNKNOWN_ERROR/usage-limit, not defects); full fresh re-verification green with real logs. Login: trimmed username-only (email rejected locally), unchanged password (incl. whitespace-only), local field errors/zero HTTP, desktop-only visibility toggle absent on mobile, single pending submission, generic credential rejection, 429 lockout honoring max(header,body) 35s/40s, 503/transport/decode retry chain, stale-view suppression on leave to /forgot-password, keyboard sign-in both roles×widths → / with correct role nav, branded PublicLayout. Commands: vitest focused 3 files/12 tests PASS; lint/format:check/build (118 modules)/git diff --check exit 0; playwright login+bootstrap+routing-shell 28 passed; timeout 360s npm run verify EXIT=0 (465 unit-component, 94 e2e, 2 visual --update-snapshots=none). Measurements: desktop inputs 400×49, visibility 44×44, submit 400×52, recovery 136×44; mobile inputs 310×49, submit 310×52, no visibility; contrast ≥4.86:1. Baselines untouched (shell-desktop 6ad577ff…, shell-mobile 152737cd…). tasks.md/progress.md untouched, no commit/push, servers stopped. Details in attempt-3 implement.json.

Reviewer: T012 accepted: Login and branded PublicLayout/AppRouter routing match spec FR-001/002/008/010/012 and design refs d04/m01; component and browser tests substantively cover keyboard sign-in for both roles at both widths, local validation with zero HTTP, desktop-only visibility, pending dedup, generic rejection, throttling and retry/stale suppression. No scope creep, no skipped/weakened tests, baselines untouched, no actionable defects found.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-4` (local logs)

- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/before-verify-1/
- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/after-focused-e2e-1/
- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/after-full-verify/
- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/t012-focused-unit-lint-build.log
- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/t012-focused-e2e.log
- .sdd/logs/002-authentication/runs/73e23d6a1c1c4b7da0b7ce7d9ddcb360/T012/attempt-3/t012-full-verify.log

## T013 — 2026-12-09T00:41:01+00:00

Developer: T013 implemented and validated: opt-in Owner shell candidate capture writes exactly 4 files to .sdd/artifacts/shell-signout/ (2 PNGs + capture/repeat manifests) via two isolated Playwright invocations; independent read-only validator checks exact output set, dimensions (1440x900, 390x844), SHA-256, reference environment and scenario mapping; repeat stability confirmed (byte-identical PNGs, matching approved baselines on unchanged shell); normal read-only visual verification still compares both original baselines; baselines untouched, no adoption, no commit/push, tasks.md/progress.md not edited.

Reviewer: T013 satisfies its acceptance criteria: opt-in candidate capture, independent manifest validation, repeat-capture stability, environment/scenario validation, and unchanged read-only baseline comparison are all supported by the supplied evidence.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1` (local logs)

- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/candidates-run1.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/candidates-run2.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/integrity-run1.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/integrity-run2.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/integrity-final.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/negative-tamper-png.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/negative-extra-file.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/negative-tamper-env.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/visual-readonly.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/format-check.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/final-lint.log
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/hashes-final.txt
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/before-implementation/
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/before-candidates-run1/
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/before-candidates-run2/
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/before-visual-readonly/
- .sdd/logs/002-authentication/runs/83170c6545264ff19ef9e94528e4e40d/T013/attempt-1/after-visual-readonly/


## T014 — Sign-out integration and shell baseline adoption

- Date: 2026-12-09T01:25:56.195646+00:00
- Status: PASS
- Figma review: desktop and mobile shell candidates reviewed and approved.
- Reference environment: configured Ubuntu/Playwright/Chromium reference environment; candidate integrity and reproducibility checks passed.
- Maintainer decision: approved exact desktop and mobile candidate bytes.
- Adopted SHA-256:
  - `shell-desktop.png`: `3a52d7faa319e2c369ba55d105ba7935787ac5bf4a8bdfc0fdb845acb6e5b93f`
  - `shell-mobile.png`: `58e30079e85473a0abcc352e1f48f76fdafedc37d39d1d243f17f746ac45aa1e`
- Preliminary verification: PASS.
- Preliminary review: PASS (attempt 6).
- Full `npm run verify`: PASS (attempt 7).
- Final independent review: PASS (attempt 7).
- Evidence: `.sdd/logs/002-authentication/runs/a66989691038455f89fe560d24b78027/T014/attempt-7/check-01.log`
- Review: `.sdd/logs/002-authentication/runs/a66989691038455f89fe560d24b78027/T014/attempt-7/review.json`

## T015 — 2026-12-09T01:37:44+00:00

Developer: T015 complete: deterministic recovery admission/resend mocks added without simulating email delivery. `requestRecovery` enforces a 60-second minimum (Recovery admission.retry interval, data-model.md) plus a stricter 3-admissions-per-15-minutes window; receipts live in the scenario store (Recovery admission.backend receipt) so countdowns survive reload/new contexts. Same POST /api/auth/recovery/requests endpoint returns observably equal 202 receipts (`{retryAfterSeconds:60}`, `Cache-Control: no-store`) and 429 `RATE_LIMITED` problems with matching body/header `Retry-After` for known and unknown addresses. CSRF, shape/media/size (400/413/415) and email validation (422) failures plus controlled 503/network overrides do not start a cooldown, issue tokens, or change credentials. Caller-supplied `recovery.requests` delegates are preserved for existing session tests.
Original extended task_id: T015 [US2] Add deterministic recovery admission/resend to `src/api/mocks/authScenarios.js`, `src/api/mocks/authHandlers.js` and `tests/unit/authRecoveryMocks.test.js`. Prerequisites T001, T002, T008. FR-003-FR-005, FR-008, FR-013, SC-002 — same endpoint for initial and repeat requests; equal accepted/throttled responses for known/unknown; 60s minimum; stricter rate limits; server countdown continuity across reload/contexts; controlled service/network failures; unchanged password; admission vs issuance without email simulation (data-model.md Recovery admission.backend receipt / retry interval). Mock-internal stricter limit chosen: 3 admissions / 15 minutes (spec prescribes no numbers). No Playwright/browser evidence produced (unit-only task); no test-results/playwright-report to copy. No commit; tasks.md/progress.md untouched. Verification results: (1) npx vitest run tests/unit/authRecoveryMocks.test.js --reporter=verbose => 1 file, 13 tests passed (60s boundary, known/unknown equality, cross-context continuity, canonical key, stricter limit 720s via client mapping, endpoint mapping, malformed 422 x3, body/media 400/413/415, CSRF 403, controlled 503/network, no token/password change). (2) npx vitest run tests/unit/authRecoveryMocks.test.js tests/unit/authSessionMocks.test.js tests/unit/authEndpoints.http.test.js tests/unit/client.http.test.js => 4 files, 283 tests passed. (3) npm run lint => exit 0. (4) npm run format:check => exit 0 (after prettier --write on the three T015 files only). (5) npm run build => exit 0 (vite build, 118 modules). git diff --check clean. Remaining note: full npm run test:unit not run per token-efficiency guidance; controller to run independent verification.

Reviewer: PASS: T015 acceptance satisfied. Deterministic recovery admission/resend implemented per FR-003-FR-005, FR-008, FR-013, SC-002 and data-model Recovery admission.backend receipt/retry interval: same endpoint, account-neutral equal 202/429 observable responses, 60s minimum plus stricter window, server-owned countdown continuity across contexts, controlled service/network failures and validation/CSRF errors do not start cooldown, admission issues no token and leaves password unchanged without simulating email delivery. No fake/skipped/weakened tests, hidden baseline writes, or scope/security defects found. Minor non-blocking observation: accountIdsByEmailKey map is built but unused on read path (neutrality achieved by not consulting it).

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/b3cee7a1a2d24d6facc10e6e3528480b/T015/attempt-3` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/b3cee7a1a2d24d6facc10e6e3528480b/T015/attempt-1/implement.log

## T016 — 2026-12-09T02:07:52+00:00

Developer: T016 implemented/repaired: ForgotPassword validates missing/whitespace/malformed trimmed email with field feedback, focus and ARIA without making a request; accepted flow stores submitted email and in-memory deadline only in memory (no persisted router state/storage), navigates replace to /forgot-password/sent; covers recognized 422 field feedback, neutral 429 cooldown/rate-limit with retry after deadline, general retry retaining address, duplicate-submit guard while pending/cooldown, detached-view AbortController abort without navigation/context publish, and login/back actions. Commands in attempt-2 evidence: lint passed, format check passed, vitest-full 16 files/497 tests passed, build passed, full verify chain passed (497 unit, 99 e2e across dev/preview/override, 2 visual) with no failure markers; attempt-1 e2e timeouts pass in isolated rerun (10 passed) and full verify despite environmental Vite ENOSPC watcher messages from .sdd tree. Browser artifacts preserved under browser-evidence before subsequent runs, including verify-run test-results/playwright-report and desktop/mobile page screenshots matching d05/m08 designs after left-alignment CSS fix. git status shows only the 11 T016 files; no servers listening on 5173-5177/5199/4173-4175.

Reviewer: T016 satisfies FR-003/FR-004/FR-008/FR-011/FR-012 and SC-001–SC-003: validation before any request with field feedback/focus/ARIA; accepted submissions navigate to the existing /forgot-password/sent route with email+deadline kept only in the in-memory recoveryRequestContext (no persisted router state, no storage); recognized 422 field mapping, neutral 429 cooldown honoring server retry metadata, retry from current view, duplicate-submission guard, detached-view abort, and login/back links all implemented and covered by substantive component tests. Full verify evidence supports the claims (497 unit, 99 e2e, 2 visual, lint, format, build). Scrutiny items resolved: 429 always carries retryAfterSeconds for recovery requests per authErrors/authEndpoints; aria-disabled pattern matches approved Login; UnauthorizedRouting route substitution preserves the 401 invariant. No fake/skipped/weakened tests, no scope creep, no security issues found.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/lint.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/format.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/vitest-full.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/build.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/verify.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/e2e-failing-specs-rerun1.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/browser-evidence/pre-existing
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/browser-evidence/rerun1-failing-specs
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/browser-evidence/verify-run
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/browser-evidence/page-desktop.png
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/1381b446d35f4bbba7b0d1b4e747acc7/T016/attempt-2/browser-evidence/page-mobile.png

## T017 — 2026-12-09T02:29:59+00:00

Developer: T017 [US2] Recovery Email Sent implemented and verified. New RecoveryEmailSent page + CSS Module, explicit branded /forgot-password/sent route in AppRouter, 19 component tests, and auth-recovery E2E (8 tests). This session repaired the last E2E failure: reload test regex `через [1-5]?\d с.` could not match received `через 60 с.` (column 6), changed to `через \d+ с.` in tests/e2e/auth-recovery.spec.js only; all 8 E2E tests then passed. Conflicts/rationale: (1) Mask: design screenshots show i••••••••r@gmail.com, but approved contract helper maskRecoveryEmail (three U+2022 bullets, optional first char, lowercase domain) wins — used existing helper. (2) Browser MSW worker in src/api/mocks/browser.js dispatches only csrf/login/me/logout (onUnhandledRequest bypass), so recovery POSTs never reach page.route; mockBootstrap.test.js pins those 4 routes and mocks were off-limits this task. E2E therefore intercepts at network level with page.route stubs on the mock-disabled origin (VITE_USE_MOCKS=false, 127.0.0.1:5175) while deterministic server logic is covered by tests/unit/authRecoveryMocks.test.js. Data model (data-model.md): Recovery admission.in-memory deadline — frontend keeps submitted address and deadline only in memory, masks locally from submitted address, nothing persisted to storage/router state; Recovery admission.retry interval — 202 retryAfterSeconds >= 60 required, longer valid server waits honored, 60s fallback otherwise. Countdown is derived from the controlled in-memory deadline (remainingSeconds via ceil), ticks are not announced (no role/aria-live), resend restart occurs only on valid acceptance or 429 with valid retry interval, duplicates blocked for pointer/keyboard/submit, stale settlements publish nothing after navigation. Verification (real commands): npx vitest run tests/component/RecoveryEmailSent.test.jsx tests/component/ForgotPassword.test.jsx tests/component/AppRouter.test.jsx tests/component/UnauthorizedRouting.test.jsx -> 4 files, 85 tests passed (earlier this attempt); re-confirmed npx vitest run tests/component/RecoveryEmailSent.test.jsx tests/component/AppRouter.test.jsx -> 2 files, 61 tests passed. npx eslint (touched files + full npm run lint) -> exit 0. npx prettier --check tests/e2e/auth-recovery.spec.js -> pass. npm run build -> exit 0 (earlier this attempt; only e2e spec changed after, build unaffected). E2E: timeout 240 npx playwright test tests/e2e/auth-recovery.spec.js --project=dev -> EXIT=0, 8 passed (8.7s) on desktop+mobile. tasks.md/progress.md untouched; no commits/pushes; no visual baselines adopted.

Reviewer: T017 satisfies FR-003, FR-004, FR-008, FR-011-FR-013 and SC-001-SC-003. Branded /forgot-password/sent route implemented with local mask via approved maskRecoveryEmail (contract prevails over screenshot rationale documented), 1-hour lifetime and spam guidance, request-form/back/login actions, direct/reload fallback without address, resend or countdown, controlled in-memory deadline deriving visible wait without per-tick announcements, longer server retry honored after reload, duplicate keyboard/pointer submission blocked, restart only on valid 202 acceptance, 429 fallback (60s default, longer valid waits honored), and stale updates aborted after navigation. Evidence: 516 unit/component tests, 107 preview E2E, 8 auth-recovery E2E and 2 visual shell tests passed with no baseline writes; scope limited to selected task files.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-1
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-2
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-3
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-4
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-5
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-6
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/c0bda66580e0440cb6f5384fbb421a34/T017/attempt-1/run-7

## T018 — 2026-12-09T02:38:18+00:00

Developer: T018 implemented in the 3 scoped files: deterministic canonical 43-char base64url tokens (32 bytes), digest-only storage, per-account issuance sequence reserved before the provider handoff, commit only on durable provider acceptance with committedAt + 60-min expiry and atomic supersession, stale-sequence discard, preservation after provider rejection/refusal/throttling, and a nonconsuming verify returning only the strict masked accountHint via maskRecoveryEmail; every unusable string maps to the same 410 RECOVERY_LINK_UNUSABLE while malformed bodies → 400 and CSRF/media/size gates → 403/415/413 (no 422). Tests went 21/25 → 25/25 after fixing: a wrong outbox/delivered variable, throttle-window aging in the provider-failure test (16-min advance), stale cached CSRF proofs after long clock advances (fresh client contexts), and a missing cooldown advance before the deferred supersession request. tasks.md/progress.md untouched; no commits made.

Reviewer: T018 acceptance verified: deterministic canonical 43-char base64url tokens stored digest-only with per-account sequence reserved before provider delivery, committed only on durable acceptance with atomic supersession, committedAt+60m expiry, stale pending discarded, preservation after provider reject/refuse and throttling, concurrency ordering covered; verify is nonconsuming, returns strict masked accountHint only for valid active links, malformed/missing/mistyped body 400 vs unusable string uniform 410, CSRF/media/size gates 403/415/413; controller log shows lint/format/528 unit (25 authRecoveryMocks)/build/107 e2e/2 visual passed; scope limited to the 3 task files, no skipped/weakened tests or baseline writes.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/4339b6e8e4464c1ab661c81d7a00ff5a/T018/attempt-1` (local logs)

- .sdd/logs/002-authentication/runs/4339b6e8e4464c1ab661c81d7a00ff5a/T018/attempt-1/pre-run-03/test-results
- .sdd/logs/002-authentication/runs/4339b6e8e4464c1ab661c81d7a00ff5a/T018/attempt-1/pre-run-03/playwright-report
- .sdd/logs/002-authentication/runs/4339b6e8e4464c1ab661c81d7a00ff5a/T018/attempt-1/pre-run-04/test-results
- .sdd/logs/002-authentication/runs/4339b6e8e4464c1ab661c81d7a00ff5a/T018/attempt-1/pre-run-04/playwright-report

## T019 — 2026-12-09T02:49:32+00:00

Developer: T019 implemented in working tree (uncommitted). New ResetPasswordRoute verification boundary + reusable InvalidRecoveryLink page/CSS, branded /reset-password route in AppRouter. Local canonical-shape check (43 base64url, final sextet mult. of 4, exactly one token param) fails closed to the invalid-link state with zero HTTP; only ApiError RECOVERY_LINK_UNUSABLE/410 maps to invalid-link, other errors (400/5xx/transport) show generic failure with retry; pending withholds the form; superseded attempts are aborted/ignored; tokens never rendered. Verified token shows «Новий пароль» + masked account hint (citation to data-model.md above isUnusableLink). Updated 4 pre-existing test files (incl. routing-shell.spec.js — outside listed files, minimal heading-expectation fix only, no baseline touched) and added 11 component tests. Existing browser evidence preserved to attempt-1/pre-run-1-* before the Playwright run; post-run evidence in run-1-*. No servers left running; tasks.md/progress.md untouched; no commits/pushes.

Reviewer: Verification boundary and Invalid Recovery Link match FR-005/FR-008/FR-011-FR-013 and d09/m12: canonical-shape local check with zero HTTP, 410-only invalid mapping, distinct retryable failures, pending form withheld, superseded results ignored, token never rendered; component/E2E/lint/format/build/visual-shell evidence passes; no baselines or progress files touched.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/9c898c9d23cb4216b930a041fd215906/T019/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/9c898c9d23cb4216b930a041fd215906/T019/attempt-1/pre-run-1-test-results
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/9c898c9d23cb4216b930a041fd215906/T019/attempt-1/pre-run-1-playwright-report
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/9c898c9d23cb4216b930a041fd215906/T019/attempt-1/run-1-test-results
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/9c898c9d23cb4216b930a041fd215906/T019/attempt-1/run-1-playwright-report

## T020 — 2026-12-09T02:58:31+00:00

Developer: T020 implemented and independently re-verified (attempt 1 code preserved, no repair needed): synchronous resetPassword in authScenarios.js revalidates token at commit before password validation (410 precedence), maps exact field errors (INVALID_FORMAT/TOO_SHORT/TOO_LONG/ALL_DECIMAL_DIGITS/ALL_WHITESPACE/MISMATCH/per-field INVALID_UNICODE), atomically consumes the token, stores the exact new password, bumps credential version, revokes all sessions for the account, and blocks stale pre-reset issuance via committedSequences; authHandlers.js POST /api/auth/recovery/reset enforces CSRF 403, media-type 415, 64KB 413, fatal-UTF8 JSON 400, exact-shape 400, then 410/422/204 with conditional clearing cookie. 36/36 HTTP tests pass; ESLint and Prettier clean.

Reviewer: T020 passes: reset scenarios implement commit-time token revalidation with 410 precedence after structural/security checks, exact password/confirmation validation, atomic consumption and credential replacement, credential-version bump, cross-client session revocation with unrelated sessions preserved, concurrent single-winner behavior, and stale-issuance protection, with non-skipped HTTP tests and controller logs supporting the claims.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/7e71c6a4b1cd4e47b3131fc439d98a1c/T020/attempt-2` (local logs)

- Preserved pre-run screenshot evidence: cp -r test-results and playwright-report to .sdd/logs/002-authentication/runs/7e71c6a4b1cd4e47b3131fc439d98a1c/T020/attempt-2/pre-run/{test-results,playwright-report} (16K and 564K).
- timeout 120 npx vitest run tests/unit/authRecoveryMocks.test.js -> Test Files 1 passed (1), Tests 36 passed (36), Vitest 5.1.2, duration 1.02s.
- npx eslint src/api/mocks/authScenarios.js src/api/mocks/authHandlers.js tests/unit/authRecoveryMocks.test.js -> exit 0, no findings.
- npx prettier --check (same 3 files) -> 'All matched files use Prettier code style!', exit 0.
- Spot-checked resetPassword in src/api/mocks/authScenarios.js: canonical-token/active/expiry revalidation returns 'unusable' (410) before field validation; per-field isWellFormed checks precede validateResetPassword (no unreachable invalid_unicode crash); atomic commit sets record consumed, stores exact password, increments credentialVersion, deletes all account sessions, raises committedSequences to block stale issuance.
- Data-model citations present in src/api/mocks/authScenarios.js lines 359-360: 'Password change.token, Password change.exact new password and Password change.exact confirmation'; Account.credential version cited at lines 106/151.
- Test coverage in tests/unit/authRecoveryMocks.test.js verified by execution: exact replacement acceptance (leading/trailing spaces + Ukrainian text + emoji), old-password and trimmed/case variants rejected, token consumption (verify+reset reuse -> 410), 410-before-422 precedence (unknown/empty/superseded/expired token with invalid fields), structural/security gates (missing CSRF 403, malformed JSON/null/missing/mistyped/extra-key 400, wrong media type 415, oversize 413) with token preserved, full field-error mapping (TOO_SHORT/TOO_LONG/ALL_DECIMAL_DIGITS incl. Arabic-Indic digits/ALL_WHITESPACE/INVALID_FORMAT CR/MISMATCH/per-field INVALID_UNICODE lone surrogate) with prior state preserved after each failure, commit-time supersession 410, 60-minute expiry boundary, concurrent double-reset exactly one 204/one 410, cross-client session revocation with unrelated owner session preserved, conditional clearing Set-Cookie only for the reset account's presented session, stale pre-reset issuance discarded after commit.
- Preserved post-run evidence: cp -r test-results/playwright-report to .sdd/logs/002-authentication/runs/7e71c6a4b1cd4e47b3131fc439d98a1c/T020/attempt-2/post-run/.
- git status --short: only the 3 T020 files modified (M src/api/mocks/authHandlers.js, M src/api/mocks/authScenarios.js, M tests/unit/authRecoveryMocks.test.js); git diff --stat: 3 files, 729 insertions. No tasks.md/progress.md edits, no commits, no baseline changes. Attempt-1 code preserved and independently re-verified; no repair patch needed.

## T021 — 2026-12-09T03:09:06+00:00

Developer: T021 implemented: resetPassword reconciled through the same changeSession mutation lock as sign-in/out. On a confirmed reset the provider advances the generation, retires CSRF, and clears identity to anonymous before the caller can navigate, even if the calling view detached (data-model.md Frontend identity citation kept in the code comment). Seven provider tests cover: shared-lock serialization + CSRF retirement (fresh proof-2 after reset), stale discovery and protected 401 suspended in decoding superseded by reset, detached-view confirmed reset (no publish callback, still reconciled), superseded confirmed reset rechecking the cookie (adopts authoritative Owner, not anonymous), ambiguous transport failure with no auto-replay and no unconfirmed success followed by a 410 RECOVERY_LINK_UNUSABLE retry, subsequent authoritative discovery adopting an unrelated Owner account, and router-level Back + persisted pageshow/bfcache staying closed after reset.

Reviewer: T021 satisfies FR-007–FR-009, FR-011, SC-005: resetPassword is reconciled through the shared changeSession mutation lock; on confirmed success generation advances, CSRF is retired and identity becomes anonymous inside the provider before the caller can navigate, including after view detachment; ambiguous failures are not replayed or treated as success and an unusable-token retry surfaces 410 RECOVERY_LINK_UNUSABLE. All seven required scenarios (shared lock/CSRF retirement, stale discovery/401 in decoding, detached view, late-mutation supersession with cookie recheck, ambiguous response + unusable retry, unrelated-account discovery, Back/bfcache) are covered by genuine assertions, and the controller's full mandatory verify (lint, format, unit, build, e2e, visual without snapshot updates) passed after the final edits.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/5b4e210539464eceb11d0aa48d069705/T021/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5b4e210539464eceb11d0aa48d069705/T021/attempt-1/pre-targeted-3 (copied before run 1)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5b4e210539464eceb11d0aa48d069705/T021/attempt-1/post-targeted-1 (copied after run 1)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5b4e210539464eceb11d0aa48d069705/T021/attempt-1/pre-targeted-4 (copied before run 2)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5b4e210539464eceb11d0aa48d069705/T021/attempt-1/post-targeted-2 (copied after run 2); each holds test-results/playwright-report only if present at copy time (none existed for these jsdom runs)

## T022 — 2026-12-10T22:54:48+00:00

Developer: T022 preserved from attempts 1-3 and re-verified in attempt-4 (no code changes needed; prior failure was INVALID_OUTPUT formatting only): PasswordChanged page shows ephemeral success-flag confirmation ('Пароль змінено' + success icon only when location state passwordChanged===true, per data-model.md Password change.ephemeral success flag), neutral login fallback on direct/reload entry, keyboard-operable 'Увійти' Link to /login, no password/token/account data carried or stored; /reset-password/done route added in AppRouter under branded PublicLayout.
Maintainer normalization: the following original observations require independent reviewer assessment and are not silently waived:
- Neutral fallback wording (heading 'Вхід', text 'Увійдіть, щоб продовжити роботу.') is agent-chosen: spec/plan/data-model prescribe only a neutral login fallback without exact wording; reviewer should confirm or amend.
- tests/e2e/routes.spec.js is outside the files listed in T022 but its stale direct-entry expectation ('Пароль змінено') conflicted with the neutral-fallback requirement; it was minimally updated to 'Вхід' (T019 precedent).
- T023 navigation wiring (success to /reset-password/done after password reset) intentionally not implemented; out of T022 scope.

Reviewer: T022 accepted: PasswordChanged implements strict ephemeral-flag confirmation with design-matched success presentation, claim-free neutral direct/reload fallback (agent wording assessed as consistent with approved login copy; no success claim or icon), secret-free rendering, and keyboard-operable «Увійти»; test expectation updates correct stale placeholder behavior without weakening confirmed-path coverage; controller verification fully green (568 unit, 107 e2e, 2 visual).

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/ee5958069936486fa0f72cf6ad905a2e/T022/attempt-7` (local logs)

- Previous attempt 3 was INVALID_OUTPUT (structured output), not code failure: its implementation was preserved and re-verified in attempt-4 with no code changes required. Pre-existing browser artifacts copied before any new Playwright run to .sdd/logs/002-authentication/runs/ee5958069936486fa0f72cf6ad905a2e/T022/attempt-4/pre-run-1-test-results/ and pre-run-1-playwright-report/ (pre-run test-results/.last-run.json status=passed).
- npx vitest run tests/component/PasswordChanged.test.jsx tests/component/AppRouter.test.jsx tests/component/UnauthorizedRouting.test.jsx -> Test Files 3 passed (3), Tests 62 passed (62), exit 0. Covers confirmed presentation via ephemeral fixture (data-model.md Password change.ephemeral success flag, ===true only), secret injection absent from DOM/storage, history-state clearing on confirm, neutral direct/reload entry, 401 handling, keyboard-operable 'Увійти' link.
- npx eslint --max-warnings 0 on all 6 JS/JSX changed files -> ESLINT_EXIT:0; npx prettier --check on all 7 changed files including CSS module -> All matched files use Prettier code style, PRETTIER_EXIT:0.
- npm run build -> exit 0, built in 170ms.
- Ephemeral Playwright probe tests/e2e/t022-probe.spec.js (created for verification, removed after run; git status confirms absent): npx playwright test tests/e2e/t022-probe.spec.js --project=dev -> 2 passed (6.1s), test-results/.last-run.json status=passed. Probe asserted on real route: direct /reset-password/done shows heading 'Вхід' with no 'Пароль змінено' text, reload stays neutral, focus+Enter on 'Увійти' navigates to /login heading 'Вхід', mobile 390x844 neutral. Artifacts preserved to attempt-4/run-1-test-results/ and attempt-4/run-1-playwright-report/.
- Screenshots saved and visually inspected: attempt-4/t022-done-direct-desktop.png (branded layout, neutral 'Вхід' + 'Увійдіть, щоб продовжити роботу.' + full-width primary 'Увійти', no success icon/text) and attempt-4/t022-done-direct-mobile.png (same neutral state, matching m11 layout). Confirmed success presentation (d08/m11: success icon, 'Пароль змінено') is covered by controlled component fixture, as direct browser entry must remain neutral.
- npx playwright test tests/e2e/routes.spec.js --project=dev -> test-results/.last-run.json status=passed, failedTests=[]; artifacts preserved to attempt-4/run-2-test-results/ and attempt-4/run-2-playwright-report/.
- git status --short shows only the 7 T022 files (4 modified, 3 untracked); git diff on specs/002-authentication/tasks.md and progress.md is empty (controller-owned files untouched); ss shows no listeners on 5173/5174/4173 (servers stopped).
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/ee5958069936486fa0f72cf6ad905a2e/T022/attempt-4/implement.json

## T023 — 2026-12-10T23:12:12+00:00

Developer: T023 implemented and verified; task checkbox left to controller. NewPassword.jsx+CSS: two masked fields with independent toggles, Ukrainian live rules (length, all-digits, all-whitespace, match), exact-string submit via resetPassword, duplicate guard, detach abort, server 422 field-error mapping with retained values/manual retry, 410 clears passwords and switches to invalid-link view, success navigates replace to /reset-password/done with ephemeral {passwordChanged:true}. ResetPasswordRoute binds display to the approved wire mask regex (verbatim from authEndpoints, 3x U+2022) and rejects a full address before rendering. Deviations noted: Figma 3 rule rows vs FR whitespace rule shown as 4th row (spec wins); Figma full address replaced by approved masked hint. Not run: visual project/baselines untouched.

Reviewer: T023 accepted: NewPassword + ResetPasswordRoute wiring satisfies FR-005–FR-009, FR-011–FR-013, SC-001–SC-003, SC-005. Masked fields, independent toggles, Ukrainian live rules, mapped server errors, exact confirmation, duplicate prevention, retry, validated-mask-only hint (full address rejected), 410-during-save clearing to same-route invalid view, detach abort, and ephemeral replace navigation to done are implemented and evidenced by 27 component tests and 6 passing Playwright tests with preserved failed-run evidence. Minor non-blocking notes: live-rule hint for CR/LF-only input can differ from the submit gate (gate is authoritative), submit uses aria-disabled with ref guard (tested), and field errors persist while typing until next submit.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/f0272d0fe04947b994686a30c73d9fe2/T023/attempt-1` (local logs)

- npx vitest run tests/component/ResetPasswordRoute.test.jsx -> 27 passed (27), exit 0 (post-Prettier)
- npm run lint -> exit 0; npm run format:check -> All matched files use Prettier code style!, exit 0
- npm run build -> vite build succeeded, exit 0
- npx playwright test tests/e2e/auth-reset.spec.js --project=dev (run 1): 4 failed / 2 passed - strict mode violation getByLabel('Новий пароль') matched section region + input; fixed spec locators to #new-password / #new-password-confirmation (spec-only change, rerun-1 evidence preserved before rerun)
- npx playwright test tests/e2e/auth-reset.spec.js --project=dev (run 2): 6 passed (6), exit 0 - desktop+mobile: save+ephemeral done+replace/Back no token, 422 mapped error with retained values and manual retry, client mismatch sends no request, independent toggles, live rules, 410 during save clears fields on same route, 410 at verify shows invalid view
- Evidence preserved at .sdd/logs/002-authentication/runs/f0272d0fe04947b994686a30c73d9fe2/T023/attempt-1/pre-e2e/ (pre-run test-results+playwright-report), rerun-1/ (failed run 1), final/ (passing run 2)

## T024 — 2026-12-10T23:26:08+00:00

Developer: T024 implemented: deterministic auth capture fixtures (6 views x desktop/mobile) in tests/visual/authCapture.js with anonymous 401 discovery partitioning, mocked recovery endpoints, empty-storage assertions, Cyrillic Inter gating, and fixed/stepped clock freezing the confirmation countdown at documented 0:45 (60s retryAfter - 15s step; Playwright page.clock fastForward/install failed in this runtime, replaced by in-page Date.now freeze via addInitScript from authTime constant, app code untouched); helper smoke test tests/visual/authCapture.spec.js attaches PNGs only (no toMatchSnapshot) plus manifest accept/reject and byte-identical repeat tests; shared tests/visual/captureManifest.js validation; opt-in visual-auth-smoke project in playwright.config.js behind PLAYWRIGHT_AUTH_CAPTURE_SMOKE=1, off by default. All 14 smoke tests pass, lint/prettier exit 0, approved baselines unchanged. tasks.md/progress.md untouched, no commits.

Reviewer: T024 satisfies acceptance: opt-in project exercises semantic readiness, anonymous role/session partitioning, mocked responses and a fixed/stepped clock for all six views at both viewports; countdown frozen at documented 0:45; synthetic data only; local Cyrillic Inter awaited; approved shell environment reused; no approved-baseline writes possible (attach-only, updateSnapshots none, in-spec hash guard); manifest validation with real tamper-reject probes. No fake/skipped/weakened tests found.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/b2c1ca1189da4883a3a8412ab05e637d/T024/attempt-1` (local logs)

- EVD=/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/b2c1ca1189da4883a3a8412ab05e637d/T024/attempt-1; copied test-results+playwright-report before each Playwright run to $EVD/before-run-01..06 and after final run to $EVD/after-run-01
- npx eslint --max-warnings 0 tests/visual/authCapture.js tests/visual/authCapture.spec.js tests/visual/captureManifest.js playwright.config.js => exit 0
- npx prettier --check tests/visual/authCapture.js tests/visual/authCapture.spec.js tests/visual/captureManifest.js playwright.config.js => exit 0 'All matched files use Prettier code style!'
- PLAYWRIGHT_AUTH_CAPTURE_SMOKE=1 npx playwright test --project=visual-auth-smoke tests/visual/authCapture.spec.js --update-snapshots=none -g "recovery-email-sent desktop" => exit 0, 1 passed (stepped-clock 0:45 freeze verified)
- PLAYWRIGHT_AUTH_CAPTURE_SMOKE=1 npx playwright test --project=visual-auth-smoke tests/visual/authCapture.spec.js --update-snapshots=none => exit 0, 14 passed (12 captures login/forgot-password/recovery-email-sent/new-password/password-changed/invalid-recovery-link x desktop/mobile + manifest accept/reject-tampering + stepped-clock byte-identical repeat)
- npx playwright test --list => 115 tests, 0 visual-auth-smoke entries (opt-in off by default); PLAYWRIGHT_AUTH_CAPTURE_SMOKE=1 npx playwright test --list --project=visual-auth-smoke => 14 tests in 1 file
- sha256sum tests/visual/baselines/*.png => shell-desktop.png 3a52d7faa319e2c369ba55d105ba7935787ac5bf4a8bdfc0fdb845acb6e5b93f, shell-mobile.png 58e30079e85473a0abcc352e1f48f76fdafedc37d39d1d243f17f746ac45aa1e (unchanged before/after; also asserted in-spec via beforeAll/afterAll)
- git status --short => M playwright.config.js, ?? tests/visual/authCapture.js, ?? tests/visual/authCapture.spec.js, ?? tests/visual/captureManifest.js; playwright.config.js diff +18 lines only (guarded PLAYWRIGHT_AUTH_CAPTURE_SMOKE=1 opt-in project, global updateSnapshots:'none' retained, reuseExistingServer:false strictPort webServer)

## T025 — 2026-12-10T23:33:42+00:00

Developer: T025 complete: opt-in visual-auth-candidates project captures 12 PNGs (6 states x 1440x900/390x844) under .sdd/artifacts/auth/ with exact capture-manifest.json; read-only integrity validator passes; baselines untouched (hashes unchanged before/after); no token/credential literals in manifest; T026 repeat capture not implemented.

Reviewer: T025 satisfied: opt-in visual-auth-candidates project captures exactly the six named auth states at 1440x900 and 390x844 under .sdd/artifacts/auth/ with an exact manifest; dimensions/SHA-256 independently verified for all 12 PNGs, read-only integrity validator passes, baselines untouched, verify script excludes candidates, and no token-bearing URLs or plaintext synthetic credentials in the manifest. T026 repeat-capture work correctly absent (repeatCapture=false).

Independent checks: 2 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/58a67f25ad2844a1931d7313cd24ae2e/T025/attempt-1` (local logs)

- .sdd/logs/002-authentication/runs/58a67f25ad2844a1931d7313cd24ae2e/T025/attempt-1/pre-run-1/{test-results,playwright-report}
- .sdd/logs/002-authentication/runs/58a67f25ad2844a1931d7313cd24ae2e/T025/attempt-1/run-1/{test-results,playwright-report,capture.log}
- .sdd/artifacts/auth/capture-manifest.json

## T026 — 2026-12-11T00:12:13+00:00

Developer: T026 candidate reproducibility verified and repaired: standalone read-only validators exercise candidates and adopted-file checks, fresh isolated pairs are byte-stable after 4-cycle repaint fix, integrity/adoption/lint/prettier/shell gates pass, all negative probes correctly fail, baselines untouched. No tasks.md/progress.md edits, commits, or baseline adoption.

Reviewer: T026 reproducibility verified. Candidate validator enforces exact 14-file set, PNG dimensions (1440x900/390x844), per-file SHA-256 against both manifests, repeat stability, and via captureManifest.js REFERENCE_ENVIRONMENT (Ubuntu 26.04.1 LTS, linux/x86_64, Playwright 1.65.1, Chromium rev 1255, uk-UA, UTC, light, reduced motion, DPR 1) plus fixed clock 2026-11-29T12:00:00.000Z and view/heading/url/role scenario mapping; font readiness enforced at capture (expectInterLoaded + fonts.ready). Adoption validator is read-only and byte-compares adopted PNGs to candidate hashes/dimensions. The 4-cycle zoom repaint in authCapture.js is justified by raster-diff evidence (1-3px fractional-edge flips), restores zoom before screenshot, and produced two identical isolated capture pairs. No baselines written, no tasks/progress edits, no skipped/weakened tests. T027 human adoption approval remains outstanding and is not granted by this review.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/afb786f67f8b45a8bc7e8d93dfd22722/T026/attempt-2` (local logs)

- npm run test:visual:auth:candidates exit 0 twice post-patch: .sdd/logs/002-authentication/runs/afb786f67f8b45a8bc7e8d93dfd22722/T026/attempt-2/candidates-pair-4cyc-1.log and candidates-pair-4cyc-2.log (12+12 captures each, all-PNG SHA-256 identical across pairs: pair-4cyc-1-sha256.txt vs pair-4cyc-2-sha256.txt, diff empty)
- npm run test:visual:auth:integrity exit 0: attempt-2/integrity-final.log (Auth candidate integrity OK, exact 14-file set incl. 12 PNGs, dimensions, per-file SHA-256 both manifests, environment: Ubuntu 26.04.1 LTS/linux/x86_64, Playwright 1.65.1, chromiumRevision 1255/159.0.8154.6, locale uk-UA, timezone UTC, light theme, reducedMotion reduce, fixed clock 2026-11-29T12:00:00.000Z, font readiness, scenario-mapping)
- node tests/visual/validateAuthAdoption.js /tmp/t026-adopted-ok .sdd/artifacts/auth exit 0: attempt-2/adoption-positive-final.log
- Expected-negative candidate probes all exit 1 with specific errors in attempt-2/: t026-neg-sha.log, t026-neg-png.log, t026-neg-env.log, t026-neg-clock.log, t026-neg-map.log, t026-neg-missingpng.log, t026-neg-missingrepeat.log, t026-neg-extra.log
- Expected-negative adoption probes exit 1: attempt-2/adoption-missing.log, adoption-missingdir.log, adoption-tampered2.log; note adoption-tampered.log exit 0 was a flawed probe using same tampered dir for both sides, superseded by adoption-tampered2.log
- Drift repair evidence: attempt-2/raster-diff-forgot-mobile.txt (3-pixel fractional-edge difference) and drift-probe-hashes.txt; authCapture.js repaint cycles increased 2->4
- npm run test:visual exit 0: attempt-2/shell-gate.log (2 passed, normal shell comparisons preserved)
- npx eslint on 5 touched JS files exit 0: attempt-2/lint-touched.log; npx prettier --check exit 0: attempt-2/format-touched.log
- Baseline hashes pre/post identical and unchanged: attempt-2/baseline-sha256-pre.txt and baseline-sha256-post.txt (shell-desktop 3a52d7fa..., shell-mobile 58e30079...); browser output archived under attempt-2/archive/ pre-rerun, after-candidates-pair, after-pair2, after-4cyc-pair1, after-4cyc-pair2, after-shell-gate
### T027 — Visual reproducibility amendment

During T027 verification, independent Chromium captures
repeatedly produced a 3-pixel rasterization difference
in forgot-password-mobile.png (0.000911% of the image).

Maintainer decision:
- Preserve the first and repeat capture sets independently.
- Validate each PNG against its own SHA-256 manifest.
- Require identical image dimensions.
- Allow a maximum differing-pixel ratio of 0.0001 (0.01%)
  between independent renders.
- Require adopted baselines to remain byte-identical
  to the human-reviewed candidates.
- Preserve all environment, scenario, integrity and
  human approval requirements.

Human baseline approval remains pending.
## T027 — Human baseline approval

**Figma review:** All twelve desktop and mobile authentication candidates were reviewed against their corresponding Figma references and accepted by the maintainer.

**Reference environment:**

```json
{
  "osRelease": "Ubuntu 26.04.1 LTS",
  "platform": "linux",
  "architecture": "x86_64",
  "playwright": "1.65.1",
  "chromiumRevision": "1255",
  "browserName": "chromium",
  "headless": true,
  "deviceScaleFactor": 1,
  "locale": "uk-UA",
  "timezoneId": "UTC",
  "colorScheme": "light",
  "reducedMotion": "reduce",
  "chromium": "159.0.8154.6"
}
```

**Adopted SHA-256:**

- `forgot-password-desktop.png`: `7cee60094d40e1ffafaecfb1a7d0dcac2132bd9a85885d70ad4cc621c07fd00b`
- `forgot-password-mobile.png`: `1f13d471dad779d1b94d8bdb28f1526be0ab82f21bd18912a6dff72cb03a4233`
- `invalid-recovery-link-desktop.png`: `9e947ded708f89d30611f4914b22a4b370b1038f72671f43985605abd4e18126`
- `invalid-recovery-link-mobile.png`: `1a57260f79f1b65adc6f45ca0ec1e4869ee79311210486f725902e3116753bc5`
- `login-desktop.png`: `841c420ccfde93ec75e3462370761b16d3e11237b8eb2aa77d0f80d006116df3`
- `login-mobile.png`: `fd43f827e97580bc1d3749717c973030fbc871f3031235938a9f6012237b8d32`
- `new-password-desktop.png`: `d6b4cd04412939584182ea7efe57ee19f0e9eab337d1845965d544abb4fc94f5`
- `new-password-mobile.png`: `fd65e5d16b2ae7c4a6399749031313b88a8feaefc8be51ebb757471027996cf3`
- `password-changed-desktop.png`: `7c88e510a33335642f05358c712c448350c31926b39af6b53ce850f7bda7ea45`
- `password-changed-mobile.png`: `a5b984506bc323c99b4d59f3131ec3d0899500861a953711c478331c5ee5ae18`
- `recovery-email-sent-desktop.png`: `0e95d4f36f3e3a1519a6ac4e9dc52963b1503e20d201f6e26ad747ae7e8f1ec2`
- `recovery-email-sent-mobile.png`: `4cc794f01439cbb750ca3dac0cb37ef7a34282964a10f2c43912c4377d75eb18`

**Maintainer decision:** Approved all twelve authentication baselines and personally copied the exact reviewed candidate bytes.

**Independent verification:**
- Candidate capture and integrity: PASS.
- Adoption integrity: PASS.
- Full npm run verify: PASS.
- Preliminary and final adoption Reviewer: PASS.

**Evidence:**
- `.sdd/logs/002-authentication/runs/145c575e7390492eae85beacae7a6c5c/T027/attempt-3/`
- `.sdd/logs/002-authentication/runs/145c575e7390492eae85beacae7a6c5c/T027/attempt-4/`


## T028 — 2026-12-11T02:03:36+00:00

Developer: T028 complete. Preserved attempt-1 implementation (read-only auth comparisons in tests/visual/auth.spec.js, visual project in playwright.config.js, warm-up screenshot determinism fix in tests/visual/authCapture.js) and completed remaining acceptance verification in attempt-2. Commands/outcomes: (1) sorted baseline-hash diff before vs after probes: exit 0, identical (baseline-hashes-sorted-diff.txt empty). (2) npx eslint on the 3 changed files: exit 0; npx prettier --check on the 3 changed files: exit 0. (3) Full unchanged 'npm run verify' (lint, format:check, unit, build, e2e, visual): VERIFY_EXIT=0 — unit 589 passed, e2e 113 passed, visual 14 passed (12 auth + 2 shell comparisons, maxDiffPixels:0/threshold:0, updateSnapshots=none). (4) Real baseline hashes re-verified after verify: all 14 unchanged (baseline-hashes-after-verify.txt). (5) Isolated-fixture probes from attempt-2: missing expected data fails ('A snapshot doesn't exist') with no bytes written; mismatched expected data fails on pixel comparison with fixture and real baseline hashes unchanged. (6) Determinism repro: 10/10 consecutive visual runs passed 14/14. Evidence (test-results/playwright-report) preserved under attempt-2 subdirs before/after runs; ports clear; no tasks.md/progress.md edits, no commit/push, baselines untouched.

Reviewer: PASS: visual project now includes auth.spec.js alongside shell.spec.js with authServer enabled; auth.spec.js iterates all 12 auth captures (6 views x desktop/mobile) plus 2 shell baselines, asserts updateSnapshots=none, and uses strict toMatchSnapshot maxDiffPixels:0/threshold:0 via approved baselines/{arg} template. Unchanged npm run verify passed (unit 589, e2e 113, visual 14/14) and lint/format on changed files passed. Isolated probes with updateSnapshots=none correctly failed for missing snapshot and for mismatched fixture (551556 pixels) in test-owned fixtures without writing baseline bytes. Independent recomputation confirms all 14 real baseline hashes still match baseline-hashes-after-verify-sorted.txt and git status shows only playwright.config.js, tests/visual/authCapture.js modified and tests/visual/auth.spec.js untracked, with no tasks.md/progress.md or baseline changes. Warm-up screenshot in authCapture.js is a documented determinism repair preserving strict comparison, supported by 10/10 repro runs.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2` (local logs)

- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/verify.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/baseline-hashes-sorted-diff.txt
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/baseline-hashes-after-verify.txt
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/probe/probe-missing.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/probe/probe-mismatch2.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/lint-changed-files.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/format-changed-files.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/repro/run1.log
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/verify-report/index.html
- .sdd/logs/002-authentication/runs/6acd7a61147c44c58ce265505545a9f2/T028/attempt-2/verify-test-results

## T029 — 2026-12-11T02:30:31+00:00

Developer: T029 completed. Changed only the 4 allowed spec files (git status confirms no tasks.md/progress.md/docs/app changes; no commit/push; no lingering servers). routes.spec.js: full 13-pattern × 3-session-state matrix on desktop+mobile plus Ukrainian 404 per state, exact reset-query/no-disclosure coverage preserved, anonymous & authenticated reload, mock-expiry redirect per role×viewport, authoritative-401 session end with deterministic Back assertion (passed both roles/viewports — Back evidence actually observed via page.goBack after expiry landing back on /login with no protected heading), and 403 CSRF sign-out preserving session. routing-shell.spec.js: per-viewport failed-sign-out (503 SERVICE_UNAVAILABLE) keeps shell/H1 with exact alert and button re-enabled, retry succeeds to /login with exactly 2 logout attempts. auth-recovery.spec.js: stateful per-email stub issuing successive deterministic tokens; neutral admission equivalence for two addresses masking alike in isolated contexts (identical status/pathname/heading/hint/guidance/countdown/storage), deterministic resend after stub+clock cooldown, accepted-admission supersession (old token 410, new valid) and failed-admission non-supersession (429, current token still valid); final fix gates 429 on cooldown expiry. auth-reset.spec.js: shared-account stub across isolated contexts — two pre-reset sessions log in with old password, reset succeeds, both sessions get authoritative 401 on next /me and redirect to /login, old password rejected with exact alert, new password logs in. Verification (all --project=dev, executed): auth-recovery 13 passed; routing-shell 4 passed; routes 104 passed; auth-reset 7 passed; combined 4-file run 128 passed (44.4s) and post-Prettier rerun 128 passed (44.9s); eslint --max-warnings 0 exit 0 on all 4 files; prettier --check clean after --write on 2 files. Evidence snapshotted before each run into run-9..run-15 under the supplied evidence directory (run-1..run-8 preserved from the prior attempt).

Reviewer: T029 satisfied. Route matrix counts all 39 combinations plus Ukrainian 404 in all three session states across roles and viewports; protected reload/expiry, sign-out success (per role, pre-existing sign-out.spec.js) and failure (Owner per viewport in routing-shell.spec.js, exact 503 alert, session retained, successful retry), related 401/403, Back/bfcache (precise persisted-pageshow assertions at component level per task allowance), neutral admission/resend, accepted/failed supersession, successful reset with old/new password checks and revocation of all pre-reset sessions on next authoritative request are all covered with isolated contexts and deterministic clocks. No skipped/weakened tests or baseline writes. Minor notes, not blockers: neutral-admission test uses two pages in one context (equivalence tuple including storage lengths still asserted equal) and failed sign-out is exercised for Owner only while success covers all roles.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/a6a8d7afbe2948ab88949b9f2dec48a1/T029/attempt-1` (local logs)

- run-9/test-results + run-9/playwright-report (pre-state snapshot before recovery rerun)
- run-10/test-results + run-10/playwright-report (recovery 13 passed)
- run-11/test-results + run-11/playwright-report (routing-shell 4 passed)
- run-12/test-results + run-12/playwright-report (routes 104 passed)
- run-13/test-results + run-13/playwright-report (combined 128 passed, pre-format)
- run-14/test-results + run-14/playwright-report (pre-state before post-format combined rerun)
- run-15/test-results + run-15/playwright-report (combined post-format 128 passed)
- run-3 + run-4..run-8 preserved from prior attempt (earlier reset/recovery iterations)
- /tmp/t029-recovery2.log (13 passed), /tmp/t029-shell.log (4 passed), /tmp/t029-routes-full.log (104 passed), /tmp/t029-combined.log + /tmp/t029-combined2.log (128 passed each), /tmp/t029-reset-full.log (7 passed)

## T030 — 2026-12-11T02:50:11+00:00

Developer: T030 attempt-2 repair. Attempt-1 test work preserved (3 spec files, 662 insertions). Attempt-2 added: (1) backend-acceptance-separate annotation+attachment in production-isolation.spec.js recording server headers, session-cookie/rotation (FR-009), backend authorization independent of guards (FR-011), and infrastructure redaction as separate Spring/deployment checks; (2) hardened href inventories (URL scheme allowlist http/https/blob/data, mailto skipped, same-origin required) in all 3 files; (3) t030-synthetic@example.com added to production-isolation outputDir scan; (4) service-worker assertions (controlled=false, registrations=0) in auth-recovery/auth-reset persistence snapshots — valid because mock-disabled origin 5175 only starts MSW under MOCK_SERVE&&DEV&&VITE_USE_MOCKS=true (src/main.jsx:8-15). Commands: eslint --max-warnings 0 on 3 files EXIT:0; prettier --write auth-reset.spec.js + --check all 3 EXIT:0; CI=1 timeout 240 npx playwright test --project=dev auth-recovery+auth-reset → .last-run.json status passed (22 tests, attempt-1 baseline expectation); CI=1 timeout 300 npx playwright test --project=preview --project=preview-development-override production-isolation.spec.js → EXIT:0, 4 passed (12.5s) covering normal and development-mode override hostile builds (VITE_USE_MOCKS=true+VITE_MOCK_ROLE=owner), incl. no-backend public usability; negative marker probes 0 hits (see evidence). Attempt-1 VALIDATION_FAILED was infra-only: controller verify died starting webServer with ENOTEMPTY on node_modules/.vite/deps before any test ran (config maps 5173 without --bypass-lock; attributed to Vite deps-cache race, out of T030 scope, not edited). Final scope: only the 3 spec files modified; ports 5173/4173/4174/5175 clear; no commits/pushes; tasks.md/progress.md untouched.

Reviewer: PASS. Scope is exactly the 3 T030 spec files. Both normal and hostile development-mode override builds are verified mock-free with no-backend public usability; synthetic markers are absent from storage, other browser persistence, logs, rendered feedback, URLs and captured Playwright evidence (independently re-probed: 0 hits); token query lifetime, controlled exit and same-origin/no-external-disclosure checks are asserted; server headers, authorization and infrastructure redaction are recorded as separate backend acceptance checks. Minor non-blocking note: the auth-reset Referer-header branch redundantly re-asserts the request-URL origin (already asserted unconditionally for every request) instead of checking referer markers like the recovery spec, but external disclosure remains covered by the unconditional same-origin assertions and document.referrer checks.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2` (local logs)

- .sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2/run-0 (pre-existing verify-abort browser output preserved before any attempt-2 run)
- .sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2/run-1 (pre-dev-run preservation)
- .sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2/run-2 (dev auth-recovery+auth-reset run output)
- .sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2/run-3 (pre-preview preservation)
- .sdd/logs/002-authentication/runs/8f3fa2196abe42649aea2fbfb2d0d591/T030/attempt-2/run-4 (preview + preview-development-override production-isolation run output, 1.4M)
- grep -R -F -a probe over run-2+run-4 test-results/playwright-report: 11 synthetic markers (3 canaries, SyntheticPass1!, SyntheticReset1!, t030-synthetic-user, t030-synthetic@example.com, auth-recovery-spec-token, reset token AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8, issued tokens AAEC-i-Zza3Ke2p_com/BAEC-i-Zza3Ke2p_com) → 0 hits each, PROBE_HITS_FLAG:0
- testInfo annotation 'backend-acceptance-separate' + attachment t030-backend-acceptance-separate.txt recorded in production-isolation run (server headers/session cookie & rotation/bootstrap authorization/infrastructure log redaction require Spring/deployment evidence; not asserted by frontend tests)

## T031 — 2026-12-11T02:57:55+00:00

Developer: T031 complete (docs-only). Rewrote docs/development.md (310 lines): setup, run-without-backend scenario controls (VITE_USE_MOCKS / VITE_MOCK_ROLE, createAuthScenario clock/id injection, mock 30m/12h expiry + 60s cooldown policy, dev-only fixture bridge via internal X-Zapasok headers), mock isolation (VITE_USE_MOCKS==='true' AND DEV in main.jsx and vite.config.js; production excludes worker/fixture), contract alignment (contract SHA-256 65dbef5a...bf7, corpus SHA-256 22416577...4cd; 7 ops table; client credentials:include + X-XSRF-TOKEN with single 403 CSRF_REJECTED refresh for /me and /logout; full error table incl. 410 RECOVERY_LINK_UNUSABLE, 413, 415, 422 VALIDATION_FAILED, 429, 503), commands (verify = lint + format:check + test:unit + build + test:e2e + test:visual; opt-in candidate/integrity/adoption listed separately, never in verify), preview/static hosting + curl smoke checks, approved visual environment (host-verified Ubuntu 26.04.1, kernel 7.0.0-48 x86_64, Node v24.15.0, npm 11.12.1) with all 14 baseline SHA-256 hashes, FR-001-FR-013 traceability per quickstart matrix (backend-pending flagged) with US1-US5 scenario line, 39-route matrix (13 patterns x 3 states x 2 viewports = 78), final verification results, and evidence pointers. Fresh verification this session: (1) python3 scripts/verify_auth_contract_evidence.py -> exit 0, published contract and corpus match passing OpenAPI/JavaScript/Java evidence; (2) npx playwright test --project=dev tests/e2e/routes.spec.js --list | grep -c 'opens .* directly' -> 78; (3) timeout 1200 npm run verify -> all stages passed per verify2.log: lint clean, format:check clean, unit 589 passed (20 files, 589 tests), build succeeded, E2E 177 passed, visual 14 passed (2 shell + 12 auth, zero-diff, --update-snapshots=none). Evidence directory: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5ecdb4364c49434ca14c3216452090ba/T031/attempt-1 (verify2.log = final full verify log; pre-verify-1/ = snapshot of test-results (14 dirs) + playwright-report copied before the run; final-verify/ = snapshot after, test-results (14 dirs) + playwright-report). Unresolved backend integration evidence reported SEPARATELY in docs/development.md, not claimed by frontend gates: cookie attributes/rotation/replay, server-side expiry, CSRF filter/origin enforcement, independent authorization, distributed revocation, token atomic activation/supersession, neutral throttling/timing, delivery-provider acceptance/queue/redaction, Java validation parity (byte limits, legacy CR/LF), production account compatibility. No tasks.md/progress.md edits, no commits, no baseline changes; git status shows only 'M docs/development.md'.

Reviewer: PASS. Docs-only change to docs/development.md (310 lines) satisfies T031 acceptance. Independently verified: published contract SHA-256 65dbef5a...bf7 and corpus 22416577...4cd match files; 7 operations in doc match OpenAPI operationIds/paths; corpus counts 14/2/14/16/4/11/5=66 match; error table (400/401x2/403x2/410/413/415/422/429/500/503) matches src/api/authErrors.js; python3 scripts/verify_auth_contract_evidence.py re-run exit 0; scenario controls/mock policy/gating spot-checked in authScenarios.js (30m idle/12h absolute/60s cooldown/3 per window/digest-only tokens), sessionFixture.js (/__fixtures__/auth-session, x-zapasok-mock-elapsed), main.jsx+vite.config.js (DEV && VITE_USE_MOCKS==='true'), client.js (credentials include, X-XSRF-TOKEN); package.json verify=lint+format+unit+build+e2e+visual with candidate/integrity/adoption opt-in separate; approved env matches host (Ubuntu 26.04.1, kernel 7.0.0-48-generic, Node v24.15.0, npm 11.12.1) and all 14 baseline SHA-256 hashes match files; FR-001-FR-013/US1-US5/SC traceability matches quickstart matrix with backend-pending flagged; route list re-run =78 'opens directly' (13x3x2=39 combos); verify2.log confirms lint/format clean, unit 589 passed (20 files), build, E2E 177 passed, visual 14 passed (12 auth+2 shell, --update-snapshots=none); pre/post verify snapshots identical (14 dirs). Backend integration evidence (cookie/rotation, expiry, CSRF, authorization, distributed revocation, token atomicity, neutral throttling/timing, delivery/redaction, Java validation parity, account compatibility) reported separately, not claimed by frontend gates. Minor wording note, non-blocking: 'byte-identical field set' for feature contract copy — files differ only in description prose (verified by diff), field set identical. No fake/skipped tests, secrets, baseline writes, commits, or out-of-scope files.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/002-authentication/runs/5ecdb4364c49434ca14c3216452090ba/T031/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5ecdb4364c49434ca14c3216452090ba/T031/attempt-1/verify2.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5ecdb4364c49434ca14c3216452090ba/T031/attempt-1/pre-verify-1/
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/002-authentication/runs/5ecdb4364c49434ca14c3216452090ba/T031/attempt-1/final-verify/
