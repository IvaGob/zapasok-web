# Tasks — 010 Final integration and live backend support

## Phase 1 — Setup

Follow [spec.md](spec.md), [plan.md](plan.md) and [quickstart.md](quickstart.md). Use the existing Node/npm toolchain and Features 001–009. The maintainer approved these five tasks for frontend readiness under the decision in spec.md. Paths are repository-relative unless linked. Braces enumerate files.

## Phase 2 — Shared prerequisites

Reuse [research](research.md) and the [operation comparison](contracts/integration.md) with [API.md](../../API.md) and [API-DIFFERENCES.md](../../API-DIFFERENCES.md). Consult only the relevant docs/api/ schemas and inspect backend source only for ambiguity. Test first. Change shared adapters only for demonstrated lossless differences within approved semantics. Preserve strict status, header, media, body and problem validation, Ukrainian field errors, one client and server authority over rules, calculations and persistence. Never invent missing values. Record conflicts for human resolution without implementing disputed behavior.

Use [ralph.json](ralph.json) for exact test paths. Extend existing tests and preserve all regressions. Ralph owns independent checks and writes progress.md. Treat specs/ as read-only. Return findings and actual results through the evidence field using register IDs. Agents run focused checks only. No backend or controller edits, redesign, new manifests, checkpoints or baseline updates.

## Phase 3 — US1 · Select the data source safely (P1, MVP)

- [x] T001 [US1] Implement backend configuration, mode switching and isolation in `vite.config.js`, `.env.example`, `src/main.jsx` and `playwright.config.js`.
  - Prerequisites — Existing frontend and controlled loopback services only.
  - Extend bootstrap and isolation checks with new `tests/fixtures/backendTargets.js`. Pin disabled-mode tests to controlled targets. Restart on one browser origin through mock → A → B → mock, including an old tab. Assert exact destination counts for discovery, writes and CSV, shared fixture state for both roles and zero fallback on outage, HTML or malformed success.
  - Apply [data-model.md](data-model.md) fields Environment selection.Execution context, Environment selection.mock flag, Environment selection.mock-only seed role and Environment selection.validated live development origin. Document restart and reload, VITE_USE_MOCKS true versus false/absent, mock-only VITE_MOCK_ROLE and server-only BACKEND_TARGET defaulting to http://localhost:8080. Reject malformed settings without echoing secrets. Proxy relative same-origin /api only in live development.
  - Gate `dev-public/mockServiceWorker.js`, `src/api/mocks/{browser,sessionFixture}.js` and fixture middleware to mock development. Block unmatched mock API forwarding. Before live discovery remove only stale app MSW, reload at most once and stop safely with tab-close guidance if still controlled. Verify both mock-flagged production builds expose no mock facilities. Resolve F1 with evidence.

## Phase 4 — US2 · Secure sessions (P1)

- [x] T002 [US2] Verify authentication and security compatibility in `src/api/{client,authEndpoints,authErrors}.js`, `src/auth/{AuthProvider.jsx,validation.js}` and `src/routing/RequireAuth.jsx`. Create `tests/live/integration.smoke.js`.
  - Prerequisites — T001.
  - Extend session and authentication checks for all seven authentication operations under docs/api/authentication.openapi.yaml. Exercise both roles, credentialed cookies, original username case and unchanged password, exact identity and UTC expiry, reload, failed login/logout, rotation, session loss, role change and public routes without loops. Check recovery privacy, cooldown, masked hints, reset, supersession, expiry and reuse.
  - Follow [data-model.md](data-model.md) fields Session.provider generation, Session.identity, Session.account username, Session.role, Session.UTC deadline, Session.session-bound in-memory proof and Write attempt.Operation, Write attempt.session generation, Write attempt.proof availability, Write attempt.dispatch state, Write attempt.validated outcome. Require current X-XSRF-TOKEN for every POST/PUT/DELETE including public calls. Renew after rotation/reset. Distinguish 401 and 403 codes. Block missing proof and never replay uncertain writes.
  - Preserve Feature 002 and `tests/unit/authEndpoints.http.test.js`. Verify the [FR-005 exception](spec.md#maintainer-decision-on-csrf-retries) with controlled responses. Only confirmed pre-mutation authentication CSRF_REJECTED permits one retry with fresh proof in the same session. Assert no further dispatch after another rejection, session change or failed renewal. Verify no retry for generic 403, transport, timeout, server, malformed success or ambiguous outcomes, or any business mutation. If non-execution is unproven, stop and report R1.
  - Test smoke refusal paths locally. Follow quickstart.md for C1, B1–B3 and R1. Require explicit opt-in and independently verify the actual upstream before credentials or writes per quickstart.md. Test a loopback proxy pointing at a mismatched target with zero credential or write dispatch. Default to anonymous reads and require confirmed disposable isolated nonproduction data before any mutation including login, reset or cleanup. Refuse unknown or production targets. Disable sensitive capture and retries. Never record credentials, cookies, proof or recovery secrets.

## Phase 5 — US3 · Shared inventory (P1)

- [x] T003 [US3] Verify shared inventory workflow compatibility in `src/api/{today,stock,receipt,shift}Endpoints.js` and `src/auth/AuthProvider.jsx`. Extend `tests/live/integration.smoke.js`.
  - Prerequisites — T002.
  - Extend inventory checks against docs/api/{today,stock,receipt,shift}.openapi.yaml. For both roles check Today totals, alerts and chart, Stock search/category, counts, detail, batches, movements, empty and missing results. Verify one receipt and shift dispatch, IDs, metrics, operator, timestamp, counts, refreshed reads, validation and uncertain outcomes.
  - Inject restricted fields at multiple depths. Reject Employee responses containing purchaseBanner or recommendedOrderQuantity before use and preserve valid Owner results. Check raw live omissions without saving bodies. Any disclosure blocks secure live acceptance under A1 even when the UI rejects it.

## Phase 6 — US4 · Owner workflows (P1)

- [x] T004 [US4] Verify Owner workflow compatibility in `src/api/{purchase,productAdmin,supplierAdmin}Endpoints.js`, `src/routing/{AppRouter,RequireOwner}.jsx` and `tests/live/integration.smoke.js`.
  - Prerequisites — T003.
  - Extend owner and administration checks against docs/api/{purchase,products,suppliers}.openapi.yaml. Compare supplier groups and UTF-8 attachment on stable data, empty results and rejected downloads. Check product and supplier creation, editing, archiving, validation, refreshed associations and supplier preservation on 409.
  - Verify hidden Employee links, redirect home and retained Stock access. Probe restricted reads, CSV and writes independently with valid session and proof. CSRF rejection cannot prove authorization. Include shared workflows and build at this milestone.

## Phase 7 — US5 · Final verification, integration report and documentation (P2)

- [x] T005 [US5] Create `README.md` and return the integration report through Ralph’s evidence field for controller publication in `specs/010-final-integration/progress.md`. Check [quickstart.md](quickstart.md) against [contracts/integration.md](contracts/integration.md).
  - Prerequisites — T004.
  - Document npm ci, browser setup, secret-free .env.example to .env.local setup, mock/live commands, BACKEND_TARGET and restart, automated checks, opt-in smoke safety and links to blockers and evidence. Explain same-origin HTTPS, cookie and recovery configuration, API forwarding, deep links excluding /api and reset no-referrer/no-store headers.
  - Use [data-model.md](data-model.md) fields Finding.ID, Finding.operation, Finding.role, Finding.expected vs documented or observed behavior, Finding.source, Finding.reproduction, Finding.impact, Finding.classification, Finding.owner and Finding.required resolution. Separate frontend fixes, backend configuration, backend code, agreements and runtime gaps.
  - Record [data-model.md](data-model.md) fields Check result.Run/date, Check result.revision, Check result.environment, Check result.role, Check result.scenario, Check result.expected, Check result.observed, Check result.status, Check result.reason and Check result.sanitized evidence reference for all eight areas by applicable role. Preserve previous results. Use only sanitized results from separate opt-in runs. Never launch live checks in Ralph.
  - Require Ralph’s single full `npm run verify` with unchanged baselines. The controller’s independent T005 result in progress.md determines final frontend readiness. Report that gate as pending before verification. Agents must never edit progress.md or claim a future pass.

## Final gates and delivery order

T001 → T002 → T003 → T004 → T005. Deliver US1 first. Shared transport, identity and smoke coverage require sequential tasks. Within each story independent checks can pair configuration with worker inspection, session with recovery tests, Today with Stock tests, CSV with supplier tests, and README rehearsal with evidence review, respectively.

**Frontend readiness** requires all mandatory controlled checks, production isolation, unchanged baselines and complete reporting. Mandatory failures block completion. Missing services, accounts, agreements and backend fixes are external findings. Record dependent live scenarios as blocked or unverified without retrying Ralph.

**Live acceptance** remains pending until all required agreements and real scenarios pass with no unresolved security gaps, Employee disclosures or duplicate executions or unauthorized resubmissions. Record observed mismatches as failed. Never count missing evidence or controlled results as live passes or infer backend approval.
