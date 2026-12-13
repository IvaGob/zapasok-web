# Frontend development

Run commands from the repository root. The examples use a POSIX shell and
the HTTP smoke check uses curl. This guide covers the authentication
feature (`specs/002-authentication`); the frontend runs against the
contract-faithful mock backend while the Spring Boot backend is stopped.

## Setup

1. Use Node.js 24.15.0 from `.nvmrc` and its bundled npm 11.12.1. With nvm,
   run `nvm install` and `nvm use`. Check the active toolchain with
   `node --version` and `npm --version`.
2. Run `npm ci` to install the versions in the committed `package-lock.json`.
   Use `npm ls --depth=0` to inspect the installed direct dependencies.
3. For browser checks, use a host with the Chromium system libraries installed.
   On Ubuntu, have an administrator provision them with
   `npm exec -- playwright install-deps chromium` if needed. Then run
   `npm exec -- playwright install chromium` as your regular user to install
   the browser matched to the locked Playwright version. Browser setup is
   separate from verification.

## Run without a backend

Start the development server with mock authentication enabled and pick the
session role for the launch:

```sh
VITE_USE_MOCKS=true VITE_MOCK_ROLE=anonymous npm run dev
VITE_USE_MOCKS=true VITE_MOCK_ROLE=employee npm run dev
VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run dev
```

Open `/login` for the Ukrainian sign-in view. The anonymous launch redirects
protected routes such as `/stock` to `/login`; both authenticated roles can
open `/stock`, and `/purchase` as an Employee redirects to `/` while an Owner
opens it. Use shell variables for a single launch, or copy
[.env.example](../.env.example) to `.env.local` for repeated launches, and
restart Vite after changing settings.

| Setting | Behavior |
| --- | --- |
| `VITE_USE_MOCKS` | The exact value `true` enables MSW browser interception and the Vite session-fixture middleware when Vite serves in development mode. Any other value leaves interception off. |
| `VITE_MOCK_ROLE` | With mocks enabled, select `anonymous`, `employee`, or `owner`. Unset and unrecognized values resolve to anonymous. The role lasts for the launch and is held in memory only. |

### Scenario controls

- `VITE_MOCK_ROLE` (above) is the only user-facing launch control. It is
  launch-scoped: changing it requires restarting Vite.
- The mock scenario store (`src/api/mocks/authScenarios.js`) accepts injected
  accounts, clock, id generator, random bytes and an optional
  `deliverRecoveryToken` callback, so Vitest and Playwright drive
  deterministic time, expiry and recovery-delivery cases without editing UI
  code. Session policy in the mock: 30-minute idle / 12-hour absolute expiry,
  60-second recovery-request cooldown, at most 3 recovery admissions per
  window, and recovery tokens stored only as digests.
- The dev-only fixture bridge (`src/api/mocks/sessionFixture.js`) keeps one
  in-memory session partition per origin at `/__fixtures__/auth-session`;
  internal `X-Zapasok-Mock*` headers and the `x-zapasok-mock-elapsed` header
  advance the shared-partition clock for tests. These headers are internal
  test plumbing, not user controls, and never reach production.
- Mock gating: `src/main.jsx` loads the MSW worker only when
  `VITE_USE_MOCKS === 'true'` **and** Vite is in development mode;
  `vite.config.js` registers the fixture middleware under the same condition.
  Production builds exclude the worker and fixture even under hostile flags,
  and start anonymous (verified in the production-isolation tests).

## Authentication contract alignment

Published contract: `docs/api/authentication.openapi.yaml` (byte-identical
field set in the feature copy under `specs/002-authentication/contracts/`).
SHA-256 of the published contract:
`65dbef5ab5c1326e3456f5fc1f4bcf943b6e2f5212efd0e11643b7e032556bf7`;
validation corpus `docs/api/authentication-validation.json` (format
version 1): `224165770c387b6143882fde0d78cad00444481077adeedecc38de21e135e4cd`.

| Operation | Method and path | Client | Mock |
| --- | --- | --- | --- |
| `acquireCsrfToken` | `GET /api/auth/csrf` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `signIn` | `POST /api/auth/login` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `getCurrentSession` | `GET /api/auth/me` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `signOut` | `POST /api/auth/logout` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `requestPasswordRecovery` | `POST /api/auth/recovery/requests` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `verifyRecoveryLink` | `POST /api/auth/recovery/verify` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |
| `resetPassword` | `POST /api/auth/recovery/reset` | `src/api/authEndpoints.js` | `src/api/mocks/authHandlers.js` |

All requests go through the centralized client (`src/api/client.js`) with
`credentials: "include"` and the `X-XSRF-TOKEN` header from the CSRF
endpoint; the client refreshes the token once on a 403 `CSRF_REJECTED` for
`/me` and `/logout`. Error mapping lives in `src/api/authErrors.js`:

| Code | HTTP status | Notes |
| --- | --- | --- |
| `BAD_REQUEST` | 400 | Generic transport fallback |
| `INVALID_CREDENTIALS` | 401 | Sign-in failure |
| `SESSION_REQUIRED` | 401 | No valid session |
| `CSRF_REJECTED` | 403 | Triggers one CSRF refresh/retry |
| `FORBIDDEN` | 403 | Authorized session, insufficient role |
| `RECOVERY_LINK_UNUSABLE` | 410 | Expired, used or superseded recovery link |
| `REQUEST_TOO_LARGE` | 413 | Transport fallback |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Transport fallback |
| `VALIDATION_FAILED` | 422 | Field errors mapped to form fields |
| `RATE_LIMITED` | 429 | Carries `retryAfterSeconds` when present |
| `INTERNAL_ERROR` | 500 | Generic server failure |
| `SERVICE_UNAVAILABLE` | 503 | Generic unavailable fallback |

Validation corpus counts (`docs/api/authentication-validation.json`):
username 14, legacy password 2, recovery email 14, reset password 16,
recovery mask 4, account hint 11, recovery token 5 (66 vectors). The shared
JavaScript validator (`src/auth/validation.js`) and the mock scenario
consume the same corpus; Unicode data is pinned to 15.1.0
(`scripts/auth-contract/unicode-15.1.0.tsv`).

Contract evidence check (OpenAPI + JavaScript/Java vector parity):

```sh
python3 scripts/verify_auth_contract_evidence.py
# auth-contract-evidence: published contract and corpus match passing
# OpenAPI and JavaScript/Java evidence
```

## Verify

After Chromium setup, run the locked install and combined check.

```sh
npm ci && npm run verify
```

Stop local dev and preview servers first. Playwright starts and stops its own
servers on loopback ports 4173–4174 and 5173–5177. Each browser invocation can
replace `test-results/` and `playwright-report/`. Copy both directories to a
unique evidence directory before running another browser check if you need to
retain screenshots or diagnostics.

| Command | Result |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Build deployable static assets in `dist/`. |
| `npm run preview` | Serve the completed build locally. |
| `npm run lint` | Check JavaScript and JSX with ESLint and fail on warnings or errors. |
| `npm run format:check` | Check formatting with Prettier. |
| `npm run test:unit` | Run Vitest unit and component suites once. |
| `npm run test:e2e` | Run functional Playwright projects (dev, preview, preview-development-override), including production mock isolation. |
| `npm run test:visual` | Compare all 14 screenshots (2 shell + 12 auth) with the approved baselines using `--update-snapshots=none`. Missing or mismatched images fail the check; no files are written. |
| `python3 scripts/verify_auth_contract_evidence.py` | Verify the published contract and validation corpus against the passing OpenAPI and JavaScript/Java evidence. |
| `npm run verify` | Run lint, formatting, unit and component tests, build, functional browser tests, then visual comparison. Stop at the first failure. Candidate capture is opt-in only and is **not** part of `verify`. |

Opt-in visual candidate commands (human review only; never part of
`verify`, never adopt baselines from automation):

| Command | Result |
| --- | --- |
| `npm run test:visual:candidates` | Capture shell candidates (twice, for stability) under `.sdd/artifacts/`. |
| `npm run test:visual:shell:integrity` | Validate captured shell candidates. |
| `npm run test:visual:auth:candidates` | Capture the 12 auth candidates (twice, for stability) under `.sdd/artifacts/`. |
| `npm run test:visual:auth:integrity` | Validate captured auth candidates. |
| `npm run test:visual:auth:adoption` | Validate an adoption package prepared for human approval. |

## Preview and static hosting

Run `npm run build`, then `npm run preview`. In the preview browser, open
`/forgot-password/sent` directly, check that `/stock` redirects to `/login`,
and open an unknown path to see the Ukrainian 404. Use preview for local
validation. For deployment, serve `dist/` on a static host. Serve existing
assets at their own URLs and configure document requests for client-side paths
to fall back to `index.html` so that direct links and reloads reach React
Router, which also renders the application's unknown-route page.

For a bounded HTTP smoke check, start each of the following in its own terminal,
one at a time. Stop each server with Ctrl-C after its check.

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

For dev, run the following and repeat using port `4173` for preview. Fetch the
entry script path from the HTML with the second curl command and confirm the
response is JavaScript. Replace the sample script path with the one in the
response, including the hashed asset path for preview.

```sh
curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-max-time 10 --max-time 3 http://127.0.0.1:5173/
curl --fail --silent --show-error --max-time 3 http://127.0.0.1:5173/src/main.jsx
```

## Visual checks and baseline approval

Approved capture environment: Ubuntu 26.04.1 LTS x86_64, Node.js 24.15.0,
npm 11.12.1 and Playwright 1.65.1 with its headless Chromium 159.0.8154.6
(revision 1255). Candidate capture and comparison share the Owner fixture at
`http://127.0.0.1:5176/` and the same viewport-only PNG settings. The host
used for this evidence matched the approved environment exactly
(`Ubuntu 26.04.1 LTS`, kernel `7.0.0-48-generic x86_64`, Node v24.15.0,
npm 11.12.1).

- Desktop is 1440 × 900 CSS pixels and mobile is 390 × 844 CSS pixels, both at DPR 1.
- Locale is `uk-UA`, time zone is UTC, and the clock is fixed at
  `2026-11-29T12:00:00.000Z`.
- The light theme and reduced motion are enabled. Capture waits for the bundled
  Cyrillic Inter font, disables animations, and hides the caret.
- Comparison uses a threshold of zero and allows zero differing pixels.

Approved baselines (SHA-256, `--update-snapshots=none`, 14 comparisons):

| Baseline | SHA-256 |
| --- | --- |
| `shell-desktop.png` | `3a52d7faa319e2c369ba55d105ba7935787ac5bf4a8bdfc0fdb845acb6e5b93f` |
| `shell-mobile.png` | `58e30079e85473a0abcc352e1f48f76fdafedc37d39d1d243f17f746ac45aa1e` |
| `auth/login-desktop.png` | `841c420ccfde93ec75e3462370761b16d3e11237b8eb2aa77d0f80d006116df3` |
| `auth/login-mobile.png` | `fd43f827e97580bc1d3749717c973030fbc871f3031235938a9f6012237b8d32` |
| `auth/forgot-password-desktop.png` | `7cee60094d40e1ffafaecfb1a7d0dcac2132bd9a85885d70ad4cc621c07fd00b` |
| `auth/forgot-password-mobile.png` | `1f13d471dad779d1b94d8bdb28f1526be0ab82f21bd18912a6dff72cb03a4233` |
| `auth/recovery-email-sent-desktop.png` | `0e95d4f36f3e3a1519a6ac4e9dc52963b1503e20d201f6e26ad747ae7e8f1ec2` |
| `auth/recovery-email-sent-mobile.png` | `4cc794f01439cbb750ca3dac0cb37ef7a34282964a10f2c43912c4377d75eb18` |
| `auth/new-password-desktop.png` | `d6b4cd04412939584182ea7efe57ee19f0e9eab337d1845965d544abb4fc94f5` |
| `auth/new-password-mobile.png` | `fd65e5d16b2ae7c4a6399749031313b88a8feaefc8be51ebb757471027996cf3` |
| `auth/password-changed-desktop.png` | `7c88e510a33335642f05358c712c448350c31926b39af6b53ce850f7bda7ea45` |
| `auth/password-changed-mobile.png` | `a5b984506bc323c99b4d59f3131ec3d0899500861a953711c478331c5ee5ae18` |
| `auth/invalid-recovery-link-desktop.png` | `9e947ded708f89d30611f4914b22a4b370b1038f72671f43985605abd4e18126` |
| `auth/invalid-recovery-link-mobile.png` | `1a57260f79f1b65adc6f45ca0ec1e4869ee79311210486f725902e3116753bc5` |

For an intentional visual change, run the opt-in candidate commands for the
affected suite and retain the candidate images, their SHA-256 hashes, and the
exact capture environment from the test report. The human maintainer reviews
both images against the [design references](design/index.md) and checks
keyboard access and Ukrainian text. Record any design or accessibility
conflict for human resolution before adoption.

Only the human maintainer may adopt or replace approved images under
`tests/visual/baselines/`. Record the approval, environment and exact image
hashes in the feature progress log, confirm the adopted images match the
approved candidates, then run `npm run test:visual`. On a missing image or
mismatch, retain the approved files and archive the Playwright diagnostics
for review. Automated agents must never adopt or overwrite visual baselines.

## Completion evidence (feature 002-authentication)

The controller records completion only after the frontend gates pass.
Backend acceptance is reported **separately** (see the last section) and is
never certified by frontend evidence.

### Requirement traceability

Per `specs/002-authentication/quickstart.md` verification matrix:

| Requirement | Coverage | Frontend evidence |
| --- | --- | --- |
| FR-001 | US5.1–5.4, SC-004 | Router/shell suites; 39 route/state combinations; both shell viewports. |
| FR-002 | US1.1–1.5, SC-001 | Unit username/password vectors; component error/pending/visibility; E2E keyboard login both roles and widths. |
| FR-003 | US2.1–2.2, SC-002 | Unit syntax/masking vectors; component local validation and retry; known/unknown status contract in mocks. |
| FR-004 | US2.1, 2.3–2.5, SC-002 | Controlled-clock countdown/resend; E2E reload, 429 retry, navigation, direct-entry fallback. Backend throttling parity pending (below). |
| FR-005 | US4.1–4.4, SC-002 | Mock token lifecycle integration tests; E2E invalid/retryable states. Backend atomicity pending (below). |
| FR-006 | US3.1–3.2, 3.4, SC-003, SC-005 | Shared JS/Java vectors (contract evidence check); component feedback, masking, toggles, field mapping; valid-link-only hint. |
| FR-007 | US3.3, 3.5, SC-005 | E2E reset, done fallback, old/new password checks, multi-session revocation in mocks. Backend atomic commit pending (below). |
| FR-008 | US1.3, 1.5, US2.2–2.4, US3.5, US4.3, SC-001 | Component duplicate-submit/pending/leave-view race tests; integration transport/abort/decode cases. |
| FR-009 | US5.1–5.3, SC-004, SC-005 | Provider discovery/retry/generation tests; scoped 401, forbidden and CSRF-refresh integration; E2E reload and sign-out. Backend cookies/expiry pending (below). |
| FR-010 | US5.4, SC-004 | E2E 39 route/state combinations, role-specific navigation, public access in all states, Ukrainian 404. |
| FR-011 | SC-005 | E2E DOM/storage/log scans with synthetic markers. Backend authorization/header/redaction checks pending (below). |
| FR-012 | SC-003 | Component keyboard/focus/accessibility assertions; 12 deterministic auth screenshots + 2 shell comparisons. |
| FR-013 | SC-001–SC-005 | Mock state unit tests; HTTP contract integration; production normal and development-mode override isolation (no mock assets, worker or sessions). |

Scenario coverage: US1 sign-in, US2 recovery request, US3 reset password,
US4 recovery-link states, US5 session lifecycle and routing.

### Route matrix results

`tests/e2e/routes.spec.js` covers 13 route patterns (5 public including the
no-token reset → invalid-link and direct `/reset-password/done` → login
fallbacks, 5 authenticated, 3 owner-only) × 3 session states
(anonymous/employee/owner) = **39 combinations**, each at desktop and mobile
viewports (78 `opens .* directly` cases confirmed by
`npx playwright test --project=dev tests/e2e/routes.spec.js --list`), plus a
Ukrainian 404 per state.

### Final verification run

Evidence run (2026-12-11, approved environment above):

- `python3 scripts/verify_auth_contract_evidence.py` — exit 0.
- `npx playwright test --project=dev tests/e2e/routes.spec.js --list | grep -c "opens .* directly"` — 78.
- `npm run verify` — **exit 0**: lint clean, format check clean, unit tests
  589 passed (20 files), build succeeded, E2E 177 passed (dev + preview +
  preview-development-override), visual 14 passed (2 shell + 12 auth,
  `--update-snapshots=none`, zero differing pixels).
- Browser evidence preserved in the task evidence directory:
  `pre-verify-1/` (snapshot before the run) and `final-verify/` (snapshot
  after the run: `test-results/` with 14 visual comparison directories and
  `playwright-report/`).

### Backend integration evidence still required

The following are **not** covered by frontend gates and require actual
Spring Boot / deployment evidence before backend acceptance:

- Session cookie attributes and rotation/replay behavior in deployment.
- Server-enforced expiry (idle and absolute) matching the contract.
- CSRF filter behavior and origin checks on the real deployment.
- Authorization enforced independently of frontend route guards.
- Distributed session-version revocation across instances after password reset.
- Recovery-token atomic activation/supersession (single-use under concurrency).
- Neutral throttling and timing parity (no account enumeration side channels).
- Delivery-provider acceptance, queueing and log redaction at every edge.
- Java-side validation parity with the shared corpus, including request-byte
  limits and legacy CR/LF handling.
- Production account compatibility (existing accounts under the new rules).

Frontend completion (this feature) requires only the frontend gates above;
the controller records completion after those pass, with the backend items
tracked separately above.
