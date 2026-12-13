# zapasOk — Frontend

Web-based inventory management system. This repository contains only the
React frontend; the backend (Spring Boot) is developed separately.

User interface text is Ukrainian. Two roles exist: **Employee** and
**Owner** (Owners inherit Employee functionality). Accounts are
provisioned by the backend — there is no self-service registration.

## Prerequisites

- Node 24.15.0, npm 11.12.1 (see `engines` in `package.json`, `.nvmrc`)
- Install dependencies and the Playwright browser:

```sh
npm ci
npx playwright install chromium
```

## Environment setup (secret-free)

`.env.example` contains no secrets. Copy it to the ignored `.env.local`
(gitignored via `.env.*`, only `.env.example` is tracked) and edit there,
or pass variables inline. Never commit credentials.

```sh
cp .env.example .env.local
```

| Variable | Values | Notes |
| --- | --- | --- |
| `VITE_USE_MOCKS` | `true` / `false` (absent = `false`) | Browser mocks only on the dev server. Restart + reload after changing. |
| `VITE_MOCK_ROLE` | `anonymous` / `employee` / `owner` | Mock-dev only seed role; ignored elsewhere. |
| `BACKEND_TARGET` | absolute HTTP(S) origin, e.g. `http://localhost:8080` | Server-only live-dev target, never exposed to the browser. Rejects empty/credentials/non-root path/query/fragment/malformed values without echoing the value. Defaults to `http://localhost:8080` when absent. |

## Run with mocks (default development)

```sh
VITE_USE_MOCKS=true VITE_MOCK_ROLE=anonymous npm run dev
```

Mock Service Worker stops unmatched `/api` forwarding (404) and production
builds expose no mock assets/handlers. Never enter credentials while a
mock worker controls the page.

## Run against a live backend (development only)

Start the designated non-production Spring Boot service, then:

```sh
VITE_USE_MOCKS=false BACKEND_TARGET=http://localhost:8080 npm run dev
```

Stop Vite and close old app tabs before switching modes; **restart and
reload** after any `BACKEND_TARGET` / `VITE_USE_MOCKS` change. In live dev,
Vite proxies only same-origin `/api` (and descendants) to `BACKEND_TARGET`,
preserving path, query, body, cookies, headers, status and binary content.
Proxy failure yields `502 application/problem+json` `BACKEND_UNAVAILABLE`
with `Cache-Control: no-store` — there is no SPA or fixture fallback. At
startup the app unregisters a stale same-origin mock worker and reloads at
most once; if still controlled, close all app tabs and reopen
(Ukrainian tab-close guidance is shown).

Confirm `/api/auth/me` stays on the frontend origin, receives a service
response and has no worker interception.

## Automated checks

```sh
npm run test:unit -- tests/unit/mockBootstrap.test.js
npm run test:e2e -- tests/e2e/mock-mode.spec.js tests/e2e/production-isolation.spec.js
npm run lint
npm run format:check
npm run build
npm run verify   # lint + format + unit + build + e2e + visual (unchanged baselines)
```

`test:visual` runs with `--update-snapshots=none`; baselines must not be
updated by automated agents. Full `npm run verify` is run once by the
Ralph controller for T005; agents run focused checks only.

## Opt-in live smoke (separate from Ralph — never in automated runs)

`tests/live/integration.smoke.js` refuses unless `LIVE_SMOKE=true` and
`BACKEND_TARGET` exactly matches the independently confirmed
`VERIFIED_TEST_UPSTREAM` (exit 2 refusals: not enabled, missing/mismatched
target, production-like host). Writes (including login) additionally
require `LIVE_ISOLATED_WRITES=true` and disposable credentials
(`LIVE_EMPLOYEE_USERNAME/PASSWORD`, `LIVE_OWNER_USERNAME/PASSWORD`, or
`LIVE_USERNAME/PASSWORD`) supplied privately, never logged. `LIVE_ORIGIN`
must be the actual frontend origin. Fresh context per identity, no
retries/traces/video/screenshots, no smoke-script retry.

```sh
LIVE_SMOKE=true BACKEND_TARGET="$VERIFIED_TEST_UPSTREAM" LIVE_ORIGIN=http://localhost:5173 node tests/live/integration.smoke.js
LIVE_SMOKE=true LIVE_ISOLATED_WRITES=true BACKEND_TARGET="$VERIFIED_TEST_UPSTREAM" LIVE_ORIGIN=http://localhost:5173 node tests/live/integration.smoke.js
```

Only against a dedicated isolated non-production origin with disposable
data and a controlled inbox. A localhost `LIVE_ORIGIN` or a write flag
alone proves nothing about the upstream. Full procedure, rehearsal and
safety rules: [quickstart.md](specs/010-final-integration/quickstart.md).

## Deployment

Run `npm run build` and serve `dist` on **same-origin HTTPS**.

- Forward `/api` unchanged to Spring Boot **before** SPA routing; preserve
  `Set-Cookie`, request cookies, CSRF proof, cache policy, content
  disposition, status and error bodies.
- Serve `index.html` for page deep links **only, excluding `/api`** —
  API failures must never fall back to HTML.
- Session cookie (production): `__Host-zapasok-session`, `Secure`,
  `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`, no persistent
  remember-me lifetime. An unprefixed cookie is allowed only on HTTP
  loopback in development.
- Recovery email links are built from the configured allowlisted frontend
  origin (`/reset-password?token=…`), never from the request `Host`.
  Serve reset routes with `Referrer-Policy: no-referrer` and
  `Cache-Control: no-store` **before subresources load**; auth API
  responses use `no-store`. Strip reset queries/sensitive data from logs,
  traces and evidence.
- Every `POST/PUT/DELETE` sends `credentials: "include"` and the current
  `X-XSRF-TOKEN`. Only Feature 002 authentication calls may retry once
  after a validated pre-mutation `403 CSRF_REJECTED` with fresh proof in
  the same session; never retry business mutations or ambiguous failures.

Detail: [backend handoff](docs/api/backend-handoff.md),
[integration contract](specs/010-final-integration/contracts/integration.md).

## Documentation and known blockers

- Requirements/design/contracts: `docs/requirements/`,
  `docs/design/index.md`, `docs/api/`, `.specify/memory/constitution.md`,
  feature specs under `specs/`.
- API contracts: [API.md](API.md); known differences/blockers:
  [API-DIFFERENCES.md](API-DIFFERENCES.md) and the finding register
  (F1 resolved; C1, B1–B3, A1, R1 open against the backend) in
  [contracts/integration.md](specs/010-final-integration/contracts/integration.md).
- Integration evidence and per-task results are published by the Ralph
  controller in
  [specs/010-final-integration/progress.md](specs/010-final-integration/progress.md);
  sanitized logs live under `.sdd/logs/010-final-integration/runs/`
  (gitignored). Live acceptance remains pending until backend agreements
  and real scenarios pass — controlled results are never live passes.

## Routing

Public: `/login`, `/forgot-password`, `/forgot-password/sent`,
`/reset-password`, `/reset-password/done`. Authenticated: `/`, `/stock`,
`/stock/:id`, `/receive`, `/shift`. Owner-only: `/purchase`, `/products`,
`/suppliers`. Unauthenticated users redirect to `/login`; Employees
attempting owner-only routes redirect to `/` and never see owner
navigation.
