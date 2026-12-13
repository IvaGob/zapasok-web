# Validation guide for the planned implementation

The proxy, controlled routing checks and smoke entry point are planned. No verification run is claimed here.

## Setup and selection

Use Node 24.15.0 and npm 11.12.1 from the repository root.

```sh
npm ci
npx playwright install chromium
VITE_USE_MOCKS=true VITE_MOCK_ROLE=anonymous npm run dev
```

Use the printed origin. Exercise both fixture roles and confirm shared inventory after writes with no upstream calls. Stop Vite and close old app tabs before switching. For live development start the designated nonproduction Spring Boot service and run

```sh
VITE_USE_MOCKS=false BACKEND_TARGET=http://localhost:8080 npm run dev
```

Alternatively copy .env.example into a new ignored .env.local and edit the flags there. Restart after changes and reload. Use [environment rules](contracts/integration.md). Confirm /api/auth/me stays on the frontend origin, receives a service response and has no worker interception. If still controlled, close all app tabs and reopen. Never enter credentials while a mock worker controls the page.

## Repeatable frontend checks

```sh
npm run test:unit -- tests/unit/mockBootstrap.test.js
npm run test:e2e -- tests/e2e/mock-mode.spec.js tests/e2e/production-isolation.spec.js
npm run verify
```

Use T002 controlled tests to verify one eligible authentication retry with fresh proof in the same session, at most one execution and no retries outside FR-005. The browser suite owns both loopback targets. Verify mock → A → B → mock on one origin, including a retained tab, and zero unintended requests. Verify backend failure never returns fixtures. Confirm mock assets, handlers, credentials and fixture routes are unavailable in production even with mock flags. Run [task selectors](plan.md) during development. Final verification includes lint, formatting, unit/component tests, build, E2E and unchanged visual comparisons.

## Opt-in runtime checks

Run separately from Ralph. Set VERIFIED_TEST_UPSTREAM to the independently confirmed test backend origin and reserve the requested frontend port for the runner. Reject an empty target. Before sending credentials or mutations, independently confirm the actual upstream against an explicitly trusted isolated nonproduction target. For local proxy checks have the runner start its own Vite process on a fresh strict port with that verified BACKEND_TARGET pinned. Never attach to an unknown listener. A localhost LIVE_ORIGIN or a write flag alone proves nothing about the upstream. Block on unresolved forwarding, redirects or mismatches. Use a dedicated nonproduction origin with isolated disposable dataset, provisioned Employee and Owner, stable recommendations, a disposable recovery account and controlled inbox. Configure session cookies, expiry, CSRF, recovery origin and delivery per the [register](contracts/integration.md). Use a fresh browser context per identity. Supply credentials interactively without echo or through a private test secret provider. Disable traces, video, screenshots, test-runner retries and secret logging. Never add a smoke-script retry. Confirm the [authentication retry boundary](contracts/integration.md#authentication-retry-boundary) before exercising rejection scenarios. If pre-mutation rejection is unproven, skip the affected live probe and record R1.

```sh
LIVE_SMOKE=true BACKEND_TARGET="$VERIFIED_TEST_UPSTREAM" LIVE_ORIGIN=http://localhost:5173 node tests/live/integration.smoke.js
```

Use the actual frontend origin. Default to anonymous reads only. Before any write including login, denial probes, recovery and cleanup, require explicit confirmation of the exact isolated nonproduction destination and disposable records. Refuse production, unknown destinations and cross-origin redirects. Only after confirming isolation run

```sh
LIVE_SMOKE=true LIVE_ISOLATED_WRITES=true BACKEND_TARGET="$VERIFIED_TEST_UPSTREAM" LIVE_ORIGIN=http://localhost:5173 node tests/live/integration.smoke.js
```

Run the operation table for both roles, including negative cases and the register’s reproduction steps. Use valid proof for role probes. Inspect Employee responses before UI filtering. Stop affected checks on disclosure. Compare fresh reads after each write. Reconcile ambiguous results before cleanup. Record time-dependent and inbox checks separately if manual. Missing accounts, service, inbox or isolation block only dependent scenarios.

## Deployment and reporting

Run `npm run build` and serve dist on same-origin HTTPS. Forward /api unchanged to Spring Boot before SPA routing. Preserve Set-Cookie, request cookies, proof, cache policy, content disposition, status and error bodies. Serve index.html for page deep links only. Enforce Referrer-Policy no-referrer and Cache-Control no-store on reset pages. Check direct navigation, HTTPS cookie attributes and API failures on an isolated deployment. Never write production data.

Return separate controlled and live results in T005 evidence. Ralph appends the report and independent verification outcome to Feature 010 progress.md. Use one [result](data-model.md) per scenario and role across authentication, Today, Stock, Receiving, Shift Closing, Purchase/CSV, Products and Suppliers. Include blocker IDs and next actions. Report actual execution only. Missing agreement keeps live acceptance open even if runtime samples pass.
