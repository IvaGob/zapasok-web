# Implementation plan for final integration

**Branch** `010-final-integration` · 2026-12-13 · [Approved specification](spec.md)

## Summary

Make one frontend selectable between MSW and same-origin Spring Boot. Prove routing and compatibility with controlled services. Record backend deficiencies without changing approved behavior.

**Frontend readiness (SC-001–003)** requires the five frontend slices below, passing mandatory checks including full verification, unchanged baselines, production isolation and complete reporting by role. Missing external prerequisites or agreements affect only the corresponding live results. Record them once and continue independent checks. A failed mandatory frontend check still blocks readiness.

**Complete live acceptance (SC-004)** remains unapproved until every required live scenario passes, contracts are confirmed, security gaps are closed and there are zero Employee disclosures or duplicate writes. Controlled evidence cannot satisfy this gate.

## Technical context

Browser SPA for desktop and mobile, Node 24.15.0, npm 11.12.1, JavaScript/JSX, React 19, Router 8, Context, Fetch, Vite 8 and MSW 3. Keep cookies browser-managed, proof in memory and persistence on Spring Boot. Use existing Vitest, RTL, Playwright, ESLint and Prettier. Two roles, eight workflow areas, no new dependencies or additional business requests for mode selection.

## Constitution check

| Principles | Before research | After design |
| --- | --- | --- |
| I, III, VIII | Maintainer approved frontend scope in spec.md. | Trace to FRs below. Use docs/api/ and existing approvals only. Defer conflicting changes for human resolution. One task per iteration, Ralph owns tracking. |
| II, IV, VII | Preserve diagrams in docs/architecture/, use cases in docs/requirements/ and docs/design/index.md. | Existing provider, guards, client and adapters retain responsibility. No redesign. Preserve accessible Ukrainian UI, security and server authority. |
| V, VI | Preserve offline MSW and regressions. | Controlled checks and opt-in smoke are separate. No controller, backend, original documentation, manifest or baseline changes. |

Planning gates pass without deviations. Implementation approval and live agreement remain separate.

## Project structure

Read [research](research.md), [state model](data-model.md), [operation comparison and findings](contracts/integration.md) and [validation guide](quickstart.md) once. Reuse that comparison across tasks. Only inspect backend source for a specific ambiguity. Use [tasks.md](tasks.md) for execution.

Paths below are relative to the named directories. Braces enumerate exact files. Extend existing tests first. Change adapters only for demonstrated, lossless differences within approved contracts. Reference contracts/integration.md by finding ID. Return new findings, evidence and owners through Ralph’s evidence field. All specs/ paths are protected during execution. Never synthesize values, relax validation or add parallel live logic.

## Five implementation tasks in order

Use the staged profile in README-SDD.md and specs/009-suppliers-administration/ralph.json as precedent. Run routine lint and format checks, then the listed independent selectors via `npm run test:unit --` or `npm run test:e2e --`. Expand paths individually in argv and required_files. Keep newly created files out of preflight until present. Run applicable build and affected flow checks during implementation. No real service in Ralph.

### T001 Backend configuration, mode switching and isolation

US1 · FR-001–002, 008, 011. Extend `.env.example`, `vite.config.js`, `src/main.jsx`, `playwright.config.js`. Inspect `src/api/mocks/{browser,sessionFixture}.js` and `dev-public/mockServiceWorker.js`. Apply F1. Enable dev-public and fixture middleware only for mocks. Fail closed on unmatched mock API calls. Before live discovery unregister only the known same-origin MSW registration, reload once if controlled and block with tab-close guidance if still controlled. Keep cleanup development-only and production free of mock references.

Use Node HTTP listeners in new `tests/fixtures/backendTargets.js`. Pin all disabled test origins to controlled services despite local env overrides. Restart Vite on one origin across modes. Assert destination counts including CSV, untouched alternate server, stale tab handling, shared mock writes for both roles and no fallback on outage, HTML or malformed bodies.

Independent checks use `tests/unit/mockBootstrap.test.js`, `tests/e2e/{mock-mode,production-isolation}.spec.js` and `npm run build`. Include malformed targets, absent/false flags and both mock-flagged production builds.

### T002 Authentication and security compatibility

US2 · FR-003–006, 008–009. Compare authentication.openapi.yaml and backend-handoff.md under docs/api/ with `src/api/{client,authEndpoints,authErrors}.js`, `src/auth/{AuthProvider.jsx,validation.js}` and `src/routing/RequireAuth.jsx`. Exercise the seven operations through controlled HTTP. Preserve username case, password bytes, cookie rotation, proof renewal after login/reset and no dispatch without proof. Check exact account, role, UTC deadline, invalid login, recovery cooldown and masking, expired/reused/superseded links, reset reconciliation, failed logout, expiry, public redirects and stale Owner state. Preserve Feature 002’s [single authentication retry](spec.md#maintainer-decision-on-csrf-retries) and existing regression tests. Verify fresh proof, unchanged session and zero execution before rejection. No automatic business write retries. Record missing guarantees under R1.

Start opt-in `tests/live/integration.smoke.js` (new) with the safety gates in quickstart.md. Cover both roles and C1/B1–B3/R1. Test its refusal paths with controlled inputs.

Independent checks use `tests/unit/{client,authEndpoints}.http.test.js`, `tests/component/{AuthProvider,UnauthorizedRouting}.test.jsx`, `tests/e2e/{login,sign-out,auth-recovery,auth-reset}.spec.js`.

### T003 Shared inventory workflow compatibility

US3 · FR-005–009. Compare docs/api/{today,stock,receipt,shift}.openapi.yaml to `src/api/{today,stock,receipt,shift}Endpoints.js`. Use the current provider identity at the protected response boundary in `src/auth/AuthProvider.jsx`. Reject unsafe Employee payloads before rendering, including nested purchaseBanner or recommendedOrderQuantity. Test injected leakage and valid Owner responses. Extend `tests/live/integration.smoke.js` with raw omission checks and report A1 without saving payloads.

Check Today metrics, alerts and chart, Stock search/category, counts, detail, batches, movements, empty and missing records. Verify one receipt and shift submission, precise success fields, refreshed reads, field errors and uncertain outcomes without replay. Leave calculations to the service.

Independent checks use `tests/unit/{today,stock,receipt,shift}Endpoints.test.js` and `tests/component/{ReceiveSave,ShiftSave}.test.jsx`. Exercise `tests/e2e/{today-dashboard,stock,receiving,shift}.spec.js` at integration.

### T004 Owner workflow compatibility

US4 · FR-005–009. Compare docs/api/{purchase,products,suppliers}.openapi.yaml to `src/api/{purchase,productAdmin,supplierAdmin}Endpoints.js`. Check `src/routing/{AppRouter,RequireOwner}.jsx` and extend `tests/live/integration.smoke.js`. Verify groups and UTF-8 attachment against stable data, empty results and no error download. Exercise supplier association, create/update/archive, validation, refreshed choices and 409 preservation. Check hidden links, direct redirect home and independent Employee denial for every restricted operation with valid proof. Retain shared Stock access.

Independent integration checks use `tests/unit/{purchaseEndpoints,productAdmin,supplierAdmin}.test.js`, `tests/component/{PurchaseActions,AppRouter}.test.jsx`, `tests/e2e/{purchase,products,suppliers}.spec.js` and `npm run build`.

### T005 Final verification, integration report and documentation

US5 · FR-008–011. Rehearse `specs/010-final-integration/quickstart.md` against `.env.example` and `package.json`. Create README.md. Return the integration report using data-model.md through T005 evidence for controller publication in specs/010-final-integration/progress.md. Cite the read-only register. Include clean setup, HTTPS deployment evidence, actual commands, results and outstanding actions. Keep live smoke outside Ralph. Include separately supplied sanitized outcomes when available. Record unavailable cases without retrying them.

The staged profile selects T005 as final_task. Require full `npm run verify` including existing visual regressions with no updates. Check baseline diff and publish separate frontend readiness and live acceptance decisions. Never turn missing live evidence into a pass.
