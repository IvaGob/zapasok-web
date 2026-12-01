---
description: "Dependency-ordered Ralph v2 tasks for Authentication and Account Recovery"
---

# Tasks — Authentication and Account Recovery

**Inputs** — [Specification](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [quickstart](quickstart.md), [feature OpenAPI comparison source](contracts/authentication.openapi.yaml), [published OpenAPI](../../docs/api/authentication.openapi.yaml), [published backend handoff](../../docs/api/backend-handoff.md), [design index](../../docs/design/index.md), [Ralph workflow](../../README-SDD.md) and [constitution](../../.specify/memory/constitution.md).

## Execution and evidence

Use one Ralph v2 Developer session per task, independent controller verification and a separate read-only Reviewer. Execute in document order. The parser reads IDs from each `Prerequisites —` line and detects the literal `Human approval required` on task lines. Shared tasks cite their stories in the prerequisite line. There are no parallel tasks. All paths are repository-relative. New filenames are proposed within the existing architecture.

Every ordinary implementation task adds or adapts tests in the same increment and passes `npm run verify` against the real application entry points. Use targeted suites for iteration and extra checks for evidence outside that command. Preserve all existing assertions that express a behavioral guarantee. Report commands and actual outcomes. Developers and Reviewers leave checkboxes, progress, commits, approved documentation, baseline files and controller policy to their authorized owners. Preserve the completed foundation artifacts.

For every view, check named controls, associated errors, visible focus, minimum 44 × 44 CSS-pixel targets, at least 4.5:1 text contrast, status announcements, keyboard and pointer operation, appropriate autocomplete, Ukrainian text and responsive layout. Use local Inter, CSS Modules, existing tokens and shared patterns. If a reference conflicts with an accessibility requirement, obtain human resolution before changing the design. Every design-dependent task uses `docs/design/screens/00_styli_ta_komponenty 1.png` and its listed exports from the same directory. Keep public paths, protected routes and the Ukrainian 404 intact.

## Phase 1 — Setup and contract approval

- [ ] T001 Human approval required — Confirm the agreed contract and evidence already published by a maintainer under `docs/api/`, against `specs/002-authentication/contracts/`.
  - Prerequisites — Maintainer-approved specification and task list, committed publication and a working read-only verifier supplied before the checkpoint opens. See preflight below. **US1–US5, FR-002–FR-011, FR-013, SC-005**
  - Acceptance — Frontend, product and backend agreement, OpenAPI validation and shared JS/Java vectors are evidenced against the exact promoted revision. The maintainer records the approvers, choices, validation commands/results, contract and vector paths and immutable revision or digest. Reviewer verifies the tracked artifacts, verifier output and an affirmative Ralph scoped approval. A feedback decision does not meet acceptance. Developer verifies evidence and reports gaps, with a clean implementation diff.
  - Verify — Check approved path, tracked revision and approval evidence, compare method/path, request/response, statuses, validation and auth requirements for all operations to the agreed handoff, then run `npm run verify` through the normal controller pipeline.

## Phase 2 — Shared validation, transport and scenario infrastructure

- [ ] T002 Implement shared identity and recovery-address validation and vectors in `src/auth/validation.js` and `tests/unit/authValidation.test.js`, consuming the approved shared corpus.
  - Prerequisites — T001. **US1–US2, FR-002–FR-004, SC-002, SC-005**
  - Acceptance and verify — Unit-test Unicode 15.1.0 username trimming, blank input, reserved @ and case-equivalent examples, and unchanged nonempty legacy passwords including spaces. Send trimmed spelling and leave canonical identity/uniqueness to the backend, with no production case-folding table. Exercise approved ASCII recovery syntax, 64/254 character limits, IDN exclusion and deterministic local masking, including known and unknown addresses. Cite [data-model.md](data-model.md) for `Account.username`, `Account.canonical username key`, `Account.verified recovery email`, `Login input.exact legacy password`, `Recovery admission.validated submitted address` and `Recovery admission.canonical throttle key`.

- [ ] T003 Add new-password and exact-confirmation rules to `src/auth/validation.js` and `tests/unit/authValidation.test.js`.
  - Prerequisites — T001, T002. **US3, FR-006, FR-011, SC-005**
  - Acceptance and verify — Test shared JS/Java corpus cases for 8–128 Unicode scalar values, Unicode 15.1.0 Nd and White_Space, supplementary characters, unpaired surrogates, CR/LF rejection and exact whitespace/case/normalization distinctions. Preserve accepted input exactly. Keep legacy validation separate. Cite [data-model.md](data-model.md) for `Password change.exact new password` and `Password change.exact confirmation`.

- [ ] T004 Extend `src/api/client.js` with contextual error metadata and Problem Details mapping in `src/api/authErrors.js`; extend `tests/unit/client.test.js` and `tests/unit/client.http.test.js`.
  - Prerequisites — T001. **US1–US5, FR-008–FR-011, SC-005**
  - Acceptance and verify — MSW HTTP tests prove credential inclusion, per-request unauthorized context compatible with existing callers, 403 preservation, recognized status/code/field mappings, unknown or malformed Problem Details fallback, retry metadata including approved header/body precedence and missing, malformed, contradictory and out-of-range values, cancellation, and distinction between HTTP, decode and transport errors. Use local Ukrainian copy and omit raw server detail or sensitive payloads from feedback, errors exposed to views and logs.

- [ ] T005 Define authentication endpoints and strict response adapters in `src/api/authEndpoints.js` over `src/api/client.js`, with `tests/unit/authEndpoints.http.test.js`.
  - Prerequisites — T001, T004. **US1–US5, FR-002–FR-009, FR-011, SC-005**
  - Acceptance and verify — Exercise the approved equivalents of CSRF bootstrap, login, session discovery, logout, shared recovery request/resend, verify and reset. MSW checks exact method, path, context and body, well-formed required fields, accepted timing and masked hint, required and valid role and username, absolute UTC expiry, and declared bodyless 204. Fail closed on absent, malformed or disallowed success data, including sensitive fields. Cite [data-model.md](data-model.md) for `Account.role`, `Authenticated account.username`, `Authenticated account.role`, `Recovery verification.masked account hint`, `Session.account`, `Session.expiresAt`, `Recovery admission.backend receipt` and `Recovery admission.retry interval`.

- [ ] T006 Wire CSRF acquisition and renewal in `src/api/authEndpoints.js` and `src/api/client.js`, with `tests/unit/authEndpoints.http.test.js`.
  - Prerequisites — T001, T005. **US1–US5, FR-008, FR-009, FR-011, SC-005**
  - Acceptance and verify — Prove credentialed acquisition and generation-bound single flight, memory-only proof, injection only on approved operations and no caller override. Refresh after identity changes. Retry at most once after the explicit agreed pre-mutation rejection; cover concurrent acquisition, rotation, obsolete acquisitions, second rejection, ordinary forbidden, transport, abort and ambiguous failure without mutation replay. Cite [data-model.md](data-model.md) for `CSRF context.server-issued anonymous or session-bound expectation`, `CSRF context.short-lived frontend memory value` and `CSRF context.generation`.

- [ ] T007 Build the auth session scenario core and MSW adapters in `src/api/mocks/authScenarios.js`, `src/api/mocks/authHandlers.js`, `tests/fixtures/mswServer.js` and `tests/unit/authSessionMocks.test.js`.
  - Prerequisites — T001, T002, T005, T006. **US1, US5, FR-002, FR-008–FR-011, FR-013, SC-005**
  - Acceptance and verify — Use isolated synthetic accounts, injected clocks/IDs and scoped response overrides. Test anonymous, Employee and Owner initialization, approved username equivalence vectors, exact credential rejection, rotation, restoration, 30-minute idle and 12-hour absolute expiry, idle refresh only on successful authenticated business operations, and logout success/current-session-only revocation and failure. Verify discovery, CSRF acquisition and recovery do not refresh idle expiry. Support multiple independent simulated sessions, controlled unauthorized, forbidden, service, network and delayed responses through HTTP. Cite [data-model.md](data-model.md) for `Account.backend account ID`, `Account.credential version`, and `Session.backend opaque identifier`, `Session.account reference`, `Session.credential version`, `Session.issue and activity timestamps` and `Session.expiry policy`. Keep all authority simulated.

- [ ] T008 Expose session scenarios to Vite and browser MSW in `vite.config.js`, `src/main.jsx`, `src/api/mocks/browser.js`, `src/api/mocks/sessionFixture.js`, `tests/e2e/mock-mode.spec.js` and `tests/e2e/production-isolation.spec.js`.
  - Prerequisites — T001, T007. **US1, US5, FR-009, FR-011, FR-013, SC-005**
  - Acceptance and verify — Register handlers before React render under the existing serve-only/DEV/exact-true conditions. Use a small reload-safe dev-only in-memory store. Each isolated partition shares synthetic accounts, cooldowns and tokens across its clients, with separate session identities. Initialize presets only in fresh partitions and prove that reload of an existing client after logout or expiry cannot reseed authentication. Verify worker order, dispatch across reload and separate simulated clients, and no fixture data, worker, mock assets, middleware or mock session in either production preview build. Keep bootstrap role injection temporarily until the discovery cutover. Replace the no-handlers assertion with a contract-handler assertion.

## Phase 3 — User Story 5, Continue or end a session safely (P1), discovery foundation

**Independent test** — Reload, expire and retry a protected session for each role, then exercise successful and failed sign-out. The visible sign-out increment is scheduled after sign-in and shares its shell adoption checkpoint.

- [ ] T009 [US5] Switch real bootstrap to single-flight discovery in `src/auth/AuthProvider.jsx`, `src/auth/useAuth.js`, `src/App.jsx`, `src/main.jsx`, `src/routing/RequireAuth.jsx` and affected routing, bootstrap and visual fixtures.
  - Prerequisites — T001, T006, T008. **FR-001, FR-008–FR-010, FR-013, SC-004**
  - Acceptance and verify — Component and browser tests cover pending, authenticated, anonymous and retryable failure, no protected flash, replacement redirect on authoritative absence, protected retry on transport/decode failure, and role/route restoration after reload. Keep protected layout scoped and direct role injection test-only if retained. Preserve Owner inheritance, public accessibility and 404. Migrate no-backend previews to controlled responses where assertions need a confirmed session outcome, plus an explicit unavailable discovery case. Migrate the preview isolation redirect assertions and real bootstrap fixtures in this increment. Keep the hostile flag assertions in both preview builds and hold protected content closed during pending or failed discovery. Keep both existing shell comparisons passing on real app discovery. Cite [data-model.md](data-model.md) for `Frontend identity.phase` and `Frontend identity.validated account`.

- [ ] T010 [US5] Add generation-bound protected requests and browser history reconciliation in `src/auth/AuthProvider.jsx`, `src/routing/AppRouter.jsx`, `src/routing/RequireAuth.jsx`, `tests/component/AuthProvider.test.jsx` and `tests/component/UnauthorizedRouting.test.jsx`.
  - Prerequisites — T001, T009. **FR-001, FR-008–FR-011, SC-004**
  - Acceptance and verify — Protected current-generation 401 clears access. Public 401 stays local and 403 preserves identity. Test concurrent discovery and stale responses including delayed decoding, cancellation and bfcache `pageshow` revalidation before exposing protected content. Keep normal Back behavior and dependency-free tests for restoration events. Cite [data-model.md](data-model.md) for `Frontend identity.monotonically advancing generation`.

- [ ] T011 [US5] Coordinate sign-in and sign-out mutations in `src/auth/AuthProvider.jsx`, `src/auth/useAuth.js` and `tests/component/AuthProvider.test.jsx`.
  - Prerequisites — T001, T010. **FR-002, FR-008, FR-009, FR-011, FR-013, SC-004**
  - Acceptance and verify — Provider tests cover one active session change, current-generation sign-in adopting role and renewing CSRF, confirmed logout or agreed definitive session absence clearing access, and ambiguous/failing logout retaining the authoritative identity with retry. An independently authoritative result still applies. Older discovery and protected 401s cannot overwrite a newer session, even after decoding. A detached view cannot publish feedback while the provider still reconciles confirmed mutations. Cite [data-model.md](data-model.md) for `Frontend identity.one active session-changing operation`.

## Phase 4 — User Story 1, Sign in (P1, MVP)

**Independent test** — Start anonymous and use role, failure and delayed scenarios at both widths through the real login route.

- [ ] T012 [US1] Implement Login and reusable public chrome in `src/pages/auth/Login.jsx`, colocated CSS Modules, `src/layouts/PublicLayout.jsx`, `src/routing/AppRouter.jsx` and affected component/browser tests.
  - Prerequisites — T001, T002, T011. **FR-001, FR-002, FR-008, FR-010, FR-012, SC-001, SC-003**
  - Design — `d04_vkhid 1.png`, `m01_vkhid 1.png`.
  - Acceptance and verify — Check both roles signing in by keyboard at both widths and reaching `/` with correct navigation, username-only input, unchanged password, local field errors without HTTP, desktop-only visibility control, pending single submission on Enter/click, generic credential rejection, approved throttling feedback and outage/decode retry and stale view suppression. Link to existing forgot route. Update placeholder assertions and retain layout/access guarantees.

## Phase 5 — User Story 5, shell sign-out and adoption (P1)

- [ ] T013 [US5] Prepare opt-in Owner shell candidate capture and evidence using `tests/visual/capture.spec.js`, `tests/visual/shellCapture.js`, `playwright.config.js` and `package.json`.
  - Prerequisites — T009, T012. **FR-001, FR-012, SC-004**
  - Design — `d01_sohodni 1.png`, `m02_sohodni 1.png` and the approved shell PNGs.
  - Acceptance and verify — Use the existing real Owner Today route and capture configuration, with output for both shell files under `.sdd/artifacts/shell-signout/` using an explicit candidate invocation. Provide the independent read-only manifest validator and repeat-capture check described below. Validate exact output set, dimensions, SHA-256, reference environment and scenario mapping. Verify stability on two isolated captures. Check the harness on the unchanged shell. Normal verification stays read-only and still compares both original baselines.

- [ ] T014 [US5] Human approval required — Integrate sign-out and adopt the two approved shell replacements as one `manual_baseline` task in `src/components/Sidebar.jsx`, `src/layouts/AppLayout.jsx`, existing CSS Modules, `tests/component/AppLayout.test.jsx`, `tests/e2e/` and the two `tests/visual/baselines/shell-*.png` paths.
  - Prerequisites — T001, T011, T013. **FR-001, FR-008–FR-013, SC-004**
  - Design — `d01_sohodni 1.png`, `m02_sohodni 1.png`, approved shell PNGs and the approved bottom-of-Sidebar and mobile header/outside-BottomNav placement.
  - Acceptance and verify — Both roles can keyboard-activate «Вийти». Check synchronous duplicate prevention, accessible pending/error/retry, replacement navigation after success, Back, reload, direct protected access, and preserved navigation and authorization. Generate both candidates after the source and tests are ready and before independent checks. The preliminary pass runs lint, format, unit, build, unfiltered functional E2E across all three projects, shell candidate capture and independent integrity/reproducibility validation. Use the manual adoption procedure below. After human adoption, require full `npm run verify` against both proposed shell images and independent review. Developer and Reviewer may only prepare and review candidates.

## Phase 6 — User Story 2, Request a recovery link (P2)

**Independent test** — Compare known and unknown synthetic addresses, registration-neutral throttling, reload, retry and fallback with a controlled clock.

- [ ] T015 [US2] Add deterministic recovery admission/resend to `src/api/mocks/authScenarios.js`, `src/api/mocks/authHandlers.js` and `tests/unit/authRecoveryMocks.test.js`.
  - Prerequisites — T001, T002, T008. **FR-003–FR-005, FR-008, FR-013, SC-002**
  - Acceptance and verify — Use the same endpoint for initial and repeat requests. Check equal observable accepted and throttled responses for known and unknown addresses, the 60-second minimum, stricter rate limits, server countdown continuity across reload/contexts, controlled service and network failures, and unchanged existing password. Exercise approved admission versus issuance semantics without simulating email delivery. Cite [data-model.md](data-model.md) for `Recovery admission.backend receipt` and `Recovery admission.retry interval`.

- [ ] T016 [US2] Implement Forgot Password and transient request context in `src/pages/auth/ForgotPassword.jsx`, `src/pages/auth/`, `src/routing/AppRouter.jsx` and colocated component tests under `tests/component/`.
  - Prerequisites — T001, T002, T012, T015. **FR-003, FR-004, FR-008, FR-011, FR-012, SC-001–SC-003**
  - Design — `d05_zabuly_parol 1.png`, `m08_zabuly_parol 1.png`.
  - Acceptance and verify — Test invalid/missing input without request, accepted navigation to the existing confirmation route, recognized field feedback, neutral cooldown/rate-limit, retry, login/back action and duplicate and detached-view behavior. Keep submitted address and deadline in memory outside persisted router state. Cite [data-model.md](data-model.md) for `Recovery admission.validated submitted address` and `Recovery admission.in-memory deadline`.

- [ ] T017 [US2] Implement Recovery Email Sent in `src/pages/auth/RecoveryEmailSent.jsx`, its CSS Module, `src/routing/AppRouter.jsx`, `tests/component/` and `tests/e2e/auth-recovery.spec.js`.
  - Prerequisites — T001, T015, T016. **FR-003, FR-004, FR-008, FR-011–FR-013, SC-001–SC-003**
  - Design — `d06_lyst_nadislano 1.png`, `m09_lyst_nadislano 1.png`.
  - Acceptance and verify — Check local mask equivalence, one-hour lifetime, spam guidance, request-form/back/login actions and direct/reload fallback without address or resend. Derive the visible wait from a controlled deadline, accept longer server retry intervals after reload, and avoid announcing each tick. Verify keyboard and pointer duplicates, restart only on valid acceptance, 429 fallback and no stale updates after navigation. After reload, verify that resubmission shows and honors a longer server wait on the request form. Cite [data-model.md](data-model.md) for `Recovery admission.in-memory deadline` and `Recovery admission.retry interval`.

## Phase 7 — User Story 4, Recover from an invalid link (P2)

**Independent test** — Open each unusable-link case and a service outage, then verify recovery actions. Exercise loss of validity during save once reset is available.

- [ ] T018 [US4] Model issuance and nonconsuming verification in `src/api/mocks/authScenarios.js`, `src/api/mocks/authHandlers.js` and `tests/unit/authRecoveryMocks.test.js`.
  - Prerequisites — T001, T015. **FR-005, FR-008, FR-011, FR-013, SC-002**
  - Acceptance and verify — Controlled HTTP tests cover deterministic canonical 43-character tokens, the strict valid-link-only masked response, missing/mistyped body versus unusable submitted value, 60-minute expiry from activation, supersession after durable provider acceptance and committed activation, concurrency ordering and preservation after unsuccessful issuance or throttling. Verify reads without consuming. Cite [data-model.md](data-model.md) for `Recovery token.random secret`, `Recovery token.server-side digest`, `Recovery token.account`, `Recovery token.per-account issuance sequence`, `Recovery token.committed issue time`, `Recovery token.expiry` and `Recovery token.disposition`.

- [ ] T019 [US4] Implement Invalid Recovery Link and the verification boundary in `src/pages/auth/InvalidRecoveryLink.jsx`, `src/pages/auth/ResetPasswordRoute.jsx`, CSS Modules, `src/routing/AppRouter.jsx`, `tests/component/` and `tests/e2e/routes.spec.js`.
  - Prerequisites — T001, T005, T006, T012, T018. **FR-005, FR-008, FR-011–FR-013, SC-002, SC-003**
  - Design — `d09_posylannia_nediisne 1.png`, `m12_posylannia_nediisne 1.png`.
  - Acceptance and verify — Keep `/reset-password` and approved query behavior while mounted. Missing/malformed local query causes no HTTP. A well-shaped request with an unusable token string receives 410 and shows one invalid-link state and its new-link/login actions. Distinguish generic 400 request failure from invalid link and cover retryable outage, withhold the password form during verification, ignore superseded view results and keep tokens out of rendered output and errors. During this increment a verified token may retain the existing reset heading while the form is pending implementation. Seed a valid synthetic token in the preserved query/non-disclosure assertion. Cite [data-model.md](data-model.md) for `Recovery verification.masked account hint`.

## Phase 8 — User Story 3, Set a new password (P2)

**Independent test** — Start with a verified synthetic link. Exercise field validation, transient failure, expiry between check and save, confirmed reset, old/new login and session revocation.

- [ ] T020 [US3] Implement reset scenarios in `src/api/mocks/authScenarios.js`, `src/api/mocks/authHandlers.js` and `tests/unit/authRecoveryMocks.test.js`.
  - Prerequisites — T001, T003, T007, T018. **FR-005–FR-009, FR-013, SC-005**
  - Acceptance and verify — HTTP tests check exact password and confirmation validation and unusable-token precedence after structural and applicable security checks, failed reset preserving valid prior state, commit-time validity, one winner under concurrent use and stale pre-reset issuance protection. Confirm consumption, old-password rejection, exact replacement acceptance and all simulated sessions revoked across isolated clients for that account while unrelated valid sessions remain usable. Cite [data-model.md](data-model.md) for `Password change.token`, `Password change.exact new password`, `Password change.exact confirmation` and `Account.credential version`.

- [ ] T021 [US3] Reconcile reset through the provider in `src/auth/AuthProvider.jsx`, `src/auth/useAuth.js` and `tests/component/AuthProvider.test.jsx`.
  - Prerequisites — T001, T010, T011, T020. **FR-007–FR-009, FR-011, SC-005**
  - Acceptance and verify — Use the same mutation lock as sign-in/out. On confirmed reset immediately advance generation, clear protected access and retire CSRF before navigation, even after form detachment. Test stale discovery/401, late mutation ordering, ambiguous reset response followed by an unusable-token retry without auto replay or unconfirmed success, subsequent authoritative discovery for an unrelated account and Back/bfcache after reset. Cite [data-model.md](data-model.md) for `Frontend identity.monotonically advancing generation` and `Frontend identity.one active session-changing operation`.

- [ ] T022 [US3] Implement Password Changed in `src/pages/auth/PasswordChanged.jsx`, CSS Module, `src/routing/AppRouter.jsx` and `tests/component/`.
  - Prerequisites — T012, T019. **FR-007, FR-011, FR-012, SC-003**
  - Design — `d08_parol_zmineno 1.png`, `m11_parol_zmineno 1.png`.
  - Acceptance and verify — Test the confirmed presentation using an ephemeral outcome in a controlled component fixture and neutral direct/reload entry on the real route. Provide a keyboard-operable «Увійти» action. No password, token or account data accompanies the outcome. Cite [data-model.md](data-model.md) for `Password change.ephemeral success flag`.

- [ ] T023 [US3] Implement New Password and wire confirmed completion in `src/pages/auth/NewPassword.jsx`, `src/pages/auth/ResetPasswordRoute.jsx`, CSS Modules, `tests/component/` and `tests/e2e/auth-reset.spec.js`.
  - Prerequisites — T001, T003, T019, T021, T022. **FR-005–FR-009, FR-011–FR-013, SC-001–SC-003, SC-005**
  - Design — `d07_novyi_parol 1.png`, `m10_novyi_parol 1.png`; approved masked address replaces the full address after verification.
  - Acceptance and verify — Check the two masked fields, independent toggles, Ukrainian live rules and mapped server errors, exact confirmation, duplicate prevention, retry, validated masked hint only and no premature success. A token becoming unusable during save clears entered passwords and renders the invalid-link view on the same route. Confirm successful save reaches done with ephemeral confirmation and replaces the tokenized entry on controlled exit. Test detaching during verification/save, manual retry after an ambiguous response and unusable-token retry, error vs success, and Back/query handling. Bind display to the approved wire mask and reject a full address. Cite [data-model.md](data-model.md) for `Password change.token`, `Password change.exact new password`, `Password change.exact confirmation`, `Password change.ephemeral success flag` and `Recovery verification.masked account hint`.

## Phase 9 — Authentication visual evidence and adoption

- [ ] T024 Implement deterministic capture fixtures in `tests/visual/authCapture.js`, with a helper smoke test under `tests/visual/` and shared manifest validation support and an opt-in Playwright project in `playwright.config.js`.
  - Prerequisites — T012, T014, T017, T019, T023. **US1–US5, FR-012, FR-013, SC-003**
  - Acceptance and verify — Use a test selector in the opt-in project to exercise semantic readiness, role/session partitioning, mocked responses and a fixed or stepped clock for every view in this increment. Freeze the confirmation countdown at a documented example (0:45 is illustrative), use synthetic addresses, and await local Cyrillic Inter. Reuse the approved shell environment. Capture helper supports both viewports without writing approved baselines.

- [ ] T025 Generate twelve opt-in candidates using `tests/visual/auth-candidates.spec.js`, `playwright.config.js` and `package.json`.
  - Prerequisites — T024. **US1–US4, FR-012, SC-003**
  - Acceptance and verify — Add `npm run test:visual:auth:candidates` selecting only candidate tests. Capture each of the six named states at 1440×900 and 390×844 under `.sdd/artifacts/auth/`, using the manifest below. Provide the exact candidate manifest and read-only integrity checks for twelve PNGs with correct dimensions and meaningful ready-state assertions. Capture evidence stays out of normal verification and contains no token-bearing URLs or plaintext credentials.

- [ ] T026 Verify candidate reproducibility in `tests/visual/auth-candidates.spec.js` and the capture metadata under `.sdd/artifacts/auth/`.
  - Prerequisites — T025. **US1–US4, FR-012, SC-003**
  - Acceptance and verify — Finish and exercise the standalone read-only candidate and adopted-file validators before T027. Repeat from fresh isolated scenarios in the reference environment. Verify per-file SHA-256 stability, exact count/dimensions, browser revision, OS/architecture, locale/time zone/theme, motion, font readiness, fixed clock and scenario mapping. Mismatches or missing evidence fail the candidate check. Preserve normal comparisons against the shell.

- [ ] T027 Human approval required — Adopt twelve reviewed authentication baselines under `tests/visual/baselines/auth/` through `manual_baseline`.
  - Prerequisites — T025, T026. **US1–US4, FR-012, SC-003**
  - Design — All six export pairs below.
  - Acceptance and verify — Reproduce and archive stable candidates for the controller's preliminary review, alongside passing `npm run verify` on the existing shell gate. Human compares all twelve against references, resolves deviations, personally copies exact reviewed bytes and follows both checkpoint stops. Full normal verification still runs at adoption. Require all twelve adopted files and evidence, including PNG hashes and environment, using the adoption-only independent required-files and manifest checks. Keep mandatory auth comparisons pending until integration.

- [ ] T028 Add read-only authentication comparisons in `tests/visual/auth.spec.js` and integrate them into the existing `visual` project in `playwright.config.js`.
  - Prerequisites — T014, T027. **US1–US5, FR-012, FR-013, SC-003**
  - Acceptance and verify — Include all twelve authentication comparisons and both shell comparisons in `npm run test:visual` via unchanged `npm run verify`. Use approved paths, strict read-only pixel expectations and existing snapshot mode. In isolated test-owned fixtures, demonstrate missing and mismatched expected data fail without writing baseline bytes. Verify real baseline hashes before and after the normal command.

## Phase 10 — Final integration and evidence

- [ ] T029 Complete route-matrix and cross-browser-context lifecycle evidence in `tests/e2e/routes.spec.js`, `tests/e2e/routing-shell.spec.js` and `tests/e2e/auth-*.spec.js`.
  - Prerequisites — T014, T017, T023, T028. **US1–US5, FR-001–FR-010, FR-012, FR-013, SC-001–SC-005**
  - Acceptance and verify — Count all 39 combinations of thirteen documented route patterns and three session states, plus Ukrainian 404 for all three. Preserve pending/failure, exact reset query and no-disclosure coverage. Exercise each role and viewport, protected reload/expiry and sign-out success/failure, related 401/403, bfcache and Back, neutral admission/resend, accepted/failed supersession, successful reset, old/new login and revocation of all pre-reset sessions on next authoritative request. Use isolated contexts and deterministic clocks. Keep precise race and accessibility assertions at component/HTTP level where browser engines cannot reliably order responses.

- [ ] T030 Finish production isolation and sensitive-data assertions in `tests/e2e/production-isolation.spec.js` and `tests/e2e/auth-*.spec.js`.
  - Prerequisites — T001, T029. **US1–US5, FR-009, FR-011, FR-013, SC-005**
  - Acceptance and verify — In both normal and development-mode override builds verify no mock assets/modules/state/session or worker under hostile flags, including no-backend public usability. Use synthetic markers to check local/session storage, other relevant browser persistence, application logs, rendered feedback and captured evidence, including Playwright reports, traces, failures and URLs. Verify token query lifetime/controlled exit and no unintended external or referrer disclosure in covered frontend requests. Record server headers, authorization and infrastructure redaction as separate backend acceptance checks.

- [ ] T031 Document developer workflows and assemble completion evidence in `docs/development.md` and controller output.
  - Prerequisites — T001, T028, T029, T030. **US1–US5, FR-001–FR-013, SC-001–SC-005**
  - Acceptance and verify — Compare implemented endpoints, fixtures and local error decisions with the published contract and vectors. Document scenario controls, ordinary verify and opt-in visual commands, mock isolation and approved environment. Report FR/SC traceability per quickstart matrix, 39 route results, twelve auth and two shell comparisons, final `npm run verify` and unresolved backend integration evidence separately. Controller records completion only after frontend gates pass. Backend acceptance requires actual Spring/deployment evidence for cookie attributes and rotation, expiry, CSRF, authorization, distributed revocation, token atomicity, neutral throttling/timing and delivery, validation parity and edge redaction.

## Dependencies and implementation strategy

The executable sequence is the numbered document order. Contract approval gates all API work explicitly. Shared validation, HTTP and scenario setup feed discovery and mutation handling, which form the sign-in MVP at T012. Shell adoption follows at T014. Recovery request and confirmation feed verification, reset and done, followed by auth visual adoption and final lifecycle evidence. A task may use a completed boundary or a controlled fixture belonging to its own increment. All story phases use serial execution in the same worktree. Use isolated scenarios within tests instead of parallel Ralph tasks.

### Contract approval procedure and open decisions

Before Ralph opens T001, the maintainer obtains documented frontend, product and backend agreement, validates the exact OpenAPI with the backend toolchain and publishes it under `docs/api/` in a human-owned commit. Commit or identify immutable revisions/digests for the shared corpus and validation evidence. Record the approved paths, approvers, decisions, exact contract/corpus revisions or digests, and JS/Java and OpenAPI validation commands and results. The [published approval record](../../docs/api/authentication-approval.json) identifies the publication paths, reviewed spec digest, corpus and validation evidence. OpenAPI 3.1.0 and OpenAPI Generator CLI 7.28.0 are recorded.

Supply a tracked, read-only contract evidence verifier in that preflight, outside the controller. It must exist and pass on the clean committed checkout **before** Ralph opens T001. It checks that the published paths and bytes match the approved immutable revision or digest, that the decision record confirms actual product and backend agreement, and that the exact contract and corpus are tied to passing OpenAPI and JS/Java evidence. It fails on missing or inconsistent evidence. Re-run it as `auth-contract-evidence` during independent T001 verification. The Reviewer also checks the decision record and affirmative scoped Ralph approval. Include the promoted revision and decision record reference in the human reason. Publication while the checkpoint is open invalidates resume. A successful T001 may have an empty implementation diff. Ralph owns its progress, checkbox and commit.

Preserve all five clarifications and the approved masking and sign-out placement. Use the maintainer-approved policies in the [published handoff](../../docs/api/backend-handoff.md) and preserve prior agreement with its recorded scope. Record the exact task-list approval and affirmative scope for the final human-published revision. The backend team owns implementation mechanisms. Track actual Spring Boot implementation, deployment and integration results separately as backend acceptance evidence. These are outside the frontend implementation prerequisites.

### Shell and authentication adoption in Ralph v2

T014 is one mixed source/test/manual-baseline checkpoint. The Developer implements sign-out and tests and generates both shell PNGs. Ralph performs independent preliminary checks and read-only candidate/source review, then stops for scoped human approval. The maintainer copies exact candidate bytes to both baseline paths without staging. On approval Ralph skips Developer, executes full `npm run verify` and runs independent read-only adoption review. After the second stop, the maintainer appends the evidence, checks only T014 and commits the reviewed source, tests, baselines and bookkeeping in one commit. Resume validates the parent, paths, bytes and evidence. Preserve prior approved bytes in Git history. The preliminary override is scoped to T014 and does not change ordinary verification.

T027 follows the same two-stop sequence. Its preliminary checks run auth capture, integrity/reproducibility validation and full `project-verify`. Adoption independently requires all twelve files and runs the manifest validator and full `project-verify`. T028 enables all twelve strict auth comparisons alongside both shell comparisons. Keep snapshot updates disabled. If adoption fails, restore the pre-adoption baseline state (restore old shell bytes for T014 or remove the uncommitted auth additions for T027), keeping the reviewed source and candidate hashes unchanged before sending scoped feedback. See [README-SDD](../../README-SDD.md#human-checkpoints-and-visual-baselines). Baseline adoption and the final manual commits belong to the maintainer.

### Future `ralph.json` recommendations

Use `schema_version: 2`, `branches: []` for the matching feature slug, and `verification.profile: "mandatory"` to inherit `project-verify`. Use non-shadowing IDs under `verification.commands` with argument arrays under `argv`. Configure T001 as `controller` with an `instruction` naming publication and affirmative approval, plus `verification.task_checks.T001: ["auth-contract-evidence"]` once the verifier and actual publication paths are assigned.

Both manual checkpoints use `mode: "manual_baseline"`, an `instruction`, `baseline_paths`, a complete `candidates` mapping and `approval_evidence: ["Figma review", "Reference environment", "Adopted SHA-256", "Maintainer decision"]`. Record each filename and digest together with that evidence.

| Command ID | Command or read-only verification |
| --- | --- |
| `shell-lint`, `shell-format`, `shell-unit`, `shell-build`, `shell-functional-e2e`, `shell-candidates` | Respectively `["npm","run",SCRIPT]` for `lint`, `format:check`, `test:unit`, `build`, `test:e2e`, `test:visual:candidates`. Use the full E2E suite, including both preview builds. |
| `shell-candidate-integrity` | `["npm","run","test:visual:shell:integrity"]` and `required_files` for the two shell PNGs and capture manifests. T013 supplies the capture and validator commands. |
| `auth-candidates` | `["npm","run","test:visual:auth:candidates"]` |
| `auth-candidate-integrity` | `["npm","run","test:visual:auth:integrity"]` and `required_files` for the twelve auth PNGs and capture manifests. T024–T026 deliver the tooling. |
| `auth-adoption-integrity` | `["npm","run","test:visual:auth:adoption"]` and `required_files` for all twelve adopted auth PNGs. Compare each against the reviewed manifest and corresponding candidate hash. |
| `auth-contract-evidence` | Read-only verifier from the maintainer preflight. Use the actual tracked contract, agreement, validation and corpus records. |

Set T014 `candidate_checks: ["shell-lint", "shell-format", "shell-unit", "shell-build", "shell-functional-e2e", "shell-candidates", "shell-candidate-integrity"]`. Include any separately required sign-out probe by its command ID. Set T027 `candidate_checks: ["auth-candidates", "auth-candidate-integrity", "project-verify"]` and `verification.task_checks.T027: ["auth-adoption-integrity"]`. Preliminary lists replace the normal plan, so the adoption check runs only on the normal adoption path. Both adoptions run the full inherited gate. Use `task_checks.T013: ["shell-candidates", "shell-candidate-integrity"]`, `task_checks.T025: ["auth-candidates"]` and `task_checks.T026: ["auth-candidates", "auth-candidate-integrity"]`. T025 validates its single capture in its own script. T026 adds the second capture and the standalone validators. Attach T028 isolated negative probes when their commands are implemented.

Use `required_files` and read-only validators for candidates under `.sdd/artifacts/`. Ralph restricts `png_artifacts` to `.visual-candidates/`; omit it here. By T026, both capture commands own fixed ignored destinations, run two isolated captures with separate `capture-manifest.json` and `repeat-manifest.json` files in their candidate directories, and assert no baseline writes. Archive functional Playwright output before candidate or visual verification reuses its report directories. Each read-only validator checks exact PNG count and names, dimensions, SHA-256, repeat stability, environment and scenario mapping. An independent rerun must reproduce the Developer candidate bytes already hashed by Ralph. Store repeat evidence separately from the live checkpoint files. The reference environment is Ubuntu 26.04.1 LTS x86_64, Playwright 1.65.1, Chromium revision 1255 headless, DPR 1, UTC, `uk-UA`, light theme, reduced motion, local Cyrillic Inter and a controlled clock. Dimensions are 1440×900 desktop and 390×844 mobile.

T014 maps `tests/visual/baselines/shell-desktop.png` and `tests/visual/baselines/shell-mobile.png` to their identically named files in `.sdd/artifacts/shell-signout/`. T027 maps each `<stem>-desktop.png` and `<stem>-mobile.png` below under `tests/visual/baselines/auth/` to its identically named file under `.sdd/artifacts/auth/`. Use those exact keys as `baseline_paths`.

Set `images.default: []`. Under `images.tasks`, attach only `e01_lyst_vidnovlennia 1.png` to T001. Attach `d01_sohodni 1.png` and `m02_sohodni 1.png` to T013 and T014. Attach each pair below to its specified view task, and all six pairs to each of T024–T028. Add `00_styli_ta_komponenty 1.png` to those UI and visual tasks. Use full repository-relative paths under `docs/design/screens/`. Both roles receive the same lists. Inspect approved baselines via their repository paths. All other tasks omit images.

| Task | Candidate stem | Desktop export | Mobile export |
| --- | --- | --- | --- |
| T012 | login | `d04_vkhid 1.png` | `m01_vkhid 1.png` |
| T016 | forgot-password | `d05_zabuly_parol 1.png` | `m08_zabuly_parol 1.png` |
| T017 | recovery-email-sent | `d06_lyst_nadislano 1.png` | `m09_lyst_nadislano 1.png` |
| T023 | new-password | `d07_novyi_parol 1.png` | `m10_novyi_parol 1.png` |
| T022 | password-changed | `d08_parol_zmineno 1.png` | `m11_parol_zmineno 1.png` |
| T019 | invalid-recovery-link | `d09_posylannia_nediisne 1.png` | `m12_posylannia_nediisne 1.png` |

Use Ubuntu 26.04.1 LTS x86_64 with pinned Playwright 1.65.1 Chromium revision 1255 in headless mode, DPR 1, UTC, `uk-UA`, light theme, reduced motion, local Cyrillic Inter and a controlled clock. The backend email export `e01_lyst_vidnovlennia 1.png` is contract-review context for T001.

### Traceability review

| Coverage | Evidence tasks |
| --- | --- |
| FR-001, FR-010 / SC-004 | T009–T010, T012–T014, T029 |
| FR-002 / SC-001 | T002, T007, T011–T012, T029 |
| FR-003–FR-004 / SC-001–SC-002 | T002, T004–T005, T015–T017, T029 |
| FR-005 / SC-002, SC-005 | T018–T020, T023, T029 |
| FR-006–FR-007 / SC-003, SC-005 | T003, T020–T023, T029 |
| FR-008 / SC-001 | T004–T006, T010–T012, T014, T016–T019, T021, T023 |
| FR-009 / SC-004–SC-005 | T004–T011, T014, T021, T029–T031 |
| FR-011 / SC-005 | T001, T004–T008, T019, T021–T023, T030–T031 |
| FR-012 / SC-003 | Six view tasks, T013–T014, T024–T028 |
| FR-013 / SC-001–SC-005 | T007–T008, T015, T018, T020, T029–T031 |
