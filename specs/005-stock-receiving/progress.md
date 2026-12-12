
## T001 — 2026-12-12T01:30:37+00:00

Developer: Gated receipt 422 override on shared isRecognizedAuthProblem (extracted from mapAuthError) so malformed problem envelopes fall back to generic mapping; added malformed-envelope tests (status/type/title/detail/retry) preserving no-retry behavior. Preserved attempt-2 protected POST /api/receipts implementation.

Reviewer: Protected POST /api/receipts is opt-in only (exact method+path, caller CSRF stripped), proof is acquired same-session before dispatch with credentials included, redirects rejected, cancellation/session changes respected, mutation never retried, and rejected proof is discarded for a future explicit action. 201 confirmation is strictly decoded (productId/batchId/movementId/newStock/daysRemaining/status) and 422 field codes are decoded to Ukrainian messages without relaxing auth filtering (malformed envelopes fall back to generic mapping). AuthProvider protectedRequest wiring matches the established Stock/Product/Today pattern; 401 behavior preserved. Maintainer mock-first approval is recorded in tasks.md, so no new approval decision is required in this phase.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3` (local logs)

- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/regression-tests.log: 274 targeted tests passed (receiptEndpoints, client, client.http, authEndpoints.http)
- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/lint.log: lint exit 0
- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/format.log: format check exit 0

## T002 — 2026-12-12T01:50:35+00:00

Developer: Implemented session-aware receipt mock with shared cloned inventory across stock/today/receipt handlers behind VITE_USE_MOCKS gate; validates session/role/CSRF/body/draft before mutation, creates one ordered batch+movement, proves SC-004, detail/list/today reads, filters/counts, low-stock alerts and Owner notice with Employee redaction, collision preservation, isolation, and unchanged reads after rejection. Fixture thresholds encoded because no approved thresholds exist: fixture date 2026-12-11; product <=2d CRITICAL, <=4d LOW, >4d OK; expiry rules per tests. Focused unit tests 182 passed; lint clean.

Reviewer: Session-aware receipt mock with shared cloned inventory behind existing VITE_USE_MOCKS dev gate; validates session, role, CSRF, body and draft before mutation; appends one ordered batch and movement; proves SC-004, matching detail/list/today reads, filters, counts, low-stock alerts, Owner notice with Employee redaction, collision preservation, partition isolation and unchanged reads after rejection. Fixture-only status thresholds are disclosed and not production logic.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/5faf1c91595c4466aae767d22b489ac5/T002/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/5faf1c91595c4466aae767d22b489ac5/T002/attempt-1/focused-tests.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/5faf1c91595c4466aae767d22b489ac5/T002/attempt-1/lint.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/5faf1c91595c4466aae767d22b489ac5/T002/attempt-1/receipt-tests-2.log

## T003 — 2026-12-12T01:59:18+00:00

Developer: T003 implemented: replaced only the protected /receive placeholder with ReceivePage (m05 fields, Ukrainian labels, back link to /stock, linked ARIA errors, keyboard/touch support, desktop width constraint) and ReceivePage.module.css using existing tokens. Loads the unfiltered Stock product list via createStockEndpoints; loading/empty/failure+retry/403 states present. Draft rules implemented for product, quantity (>= 0.001, comma decimal), received date, optional expiry (equal valid, earlier invalid), fixed unit labels, and automatic expiry suggestion from defaultShelfLifeDays with manual edit/clear persisting across received-date changes and product-change reset. Invalid drafts send nothing; no receipt POST added (T004). Signed-out redirect covered at router level. UnauthorizedRouting probe moved from /receive to the remaining /shift placeholder, following the prior /stock replacement pattern, preserving existing routing probes.

Reviewer: Reviewed T003 diff against spec/data-model/plan and m05: only the protected /receive placeholder was replaced with ReceivePage and its CSS Module under RequireAuth/AppLayout; shell, unfiltered Stock list, fixed unit labels and existing tokens reused; Ukrainian m05 labels, field order, back link to /stock, linked ARIA errors, keyboard/touch controls and desktop width constraint present. Draft rules verified for product, quantity >=0.001 with comma decimal, valid received date, optional expiry (equal valid, earlier invalid), blank expiry without date/default, UTC automatic suggestion, and manual edit/clear persisting across received-date changes with product-change reset. Invalid drafts send nothing and no receipt POST was added (T004 scope). Owner-only routing preserved; UnauthorizedRouting probe moved from /receive to remaining /shift placeholder following the established pattern, not weakened. Informational note: retry button sizing matches the existing Stock/Today pages exactly; 403 denied state is implemented though not explicitly required in T003 test list.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/aa3d4905c22e4b7ab29e03db2a58f725/T003/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/aa3d4905c22e4b7ab29e03db2a58f725/T003/attempt-1/focused-checks.txt (npm run test:unit -- ReceivePage AppRouter UnauthorizedRouting: 3 files, 65 tests passed; eslint OK; prettier --check OK)
- src/pages/ReceivePage.jsx
- src/pages/ReceivePage.module.css
- src/routing/AppRouter.jsx
- tests/component/ReceivePage.test.jsx
- tests/component/UnauthorizedRouting.test.jsx

## T004 — 2026-12-12T02:32:33+00:00

Developer: Repaired attempt-2 misclassification: removed redundant `(kind==='decode' && status!==201)` clause in ReceivePage handleSubmit so preparation error triggers only on proof-stage beforeDispatch (set in client.js protectedWrite for all proof transport/HTTP/decode failures, zero POSTs); receipt-stage invalid success (HTTP 200 instead of required 201) and other decode errors now correctly fall through to unconfirmed/uncertain outcome directing user to «Склад» with exactly one POST and no automatic replay. Added ReceiveSave page test covering HTTP 200 invalid success via expectUncertain helper. Preserved attempt-1 beforeDispatch fix, matching-confirmation, stale-result, read-retry, 422/404/403 handling.

Reviewer: Save lifecycle meets T004: lock and progress are set synchronously before proof acquisition and POST with duplicate-submit guard; proof failures produce zero POSTs; matching 201 confirmation shows server balance with submitted product/unit; 422 retains draft for explicit correction, 404 reloads choices, 403 shows denial; transport loss, mismatched/invalid confirmation and 5xx show unconfirmed state directing to «Склад» with exactly one POST and no replay; read failure after confirmation retries only the read; stale results are ignored. Informational notes: beforeDispatch is checked after status branches, so proof-stage 401 follows session invalidation and 403 shows denial per the lifecycle table while still guaranteeing zero POSTs; the generation-guarded finally could leave the lock set if the request-function identity changed while mounted, which is unreachable with AuthProvider's stable protectedRequest and RequireAuth unmounting on session change.

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/e4e95322a37c4d88991af481ed46a2e8/T004/attempt-3` (local logs)

- npx vitest run tests/component/ReceiveSave.test.jsx tests/unit/receiptEndpoints.test.js — 2 files, 39 tests passed (includes proof preparation/transport/server-error zero-POST tests, new HTTP 200 uncertain test, transport/mismatch/5xx uncertain tests)
- npm run test:unit — 31 files, 827 tests passed, exit 0
- npm run lint — exit 0
- npm run format:check — exit 0, all matched files pass Prettier
- npm run build — exit 0, built in 210ms
- src/pages/ReceivePage.jsx:397 preparation now gated solely on error?.beforeDispatch; src/pages/ReceivePage.jsx:400 falls through to uncertain
- Evidence dir: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/e4e95322a37c4d88991af481ed46a2e8/T004/attempt-3

## T005 — 2026-12-12T02:41:15+00:00

Developer: Added authenticated @dev-only Playwright journey in `tests/e2e/receiving.spec.js` (only working-tree change): 6 tests parameterizing Employee+Owner x desktop+mobile with isolated sign-ins, flour #14 +30 to sufficient stock (20->50kg, 5 days, OK), triple-click pending lock asserting exactly one POST /api/receipts, one new batch and movement, and correct first-revisit Stock ('6 produkiv · 3 potrebuut uvahu', flour /stock/14 50kg/5 dn/Norma) and Today (bell: 4, Zakinechuyetsya only Tsukor bilyi; owner banner present, urgent flour gone) lists/counts, plus separate signed-out redirect checks on both viewports. All 6 pass; eslint/prettier clean. Screenshots for all 4 role/size variants inspected against m05 and desktop design system (field order, focused date, blank expiry, full-width submit, active nav); in-test overflow assertion also passes. Passing artifacts copied into the evidence dir (was stale failed-run data). Per tasks.md Final phase, full `npm run verify` remains Ralph's; no baselines/manifests touched.

Reviewer: Only change is untracked tests/e2e/receiving.spec.js; no baselines, manifests, or other files touched (git status confirms). Journey parameterizes Employee and Owner on desktop (1440) and mobile (390) with fresh isolated sign-ins, receives flour #14 (+30kg to 50kg sufficient, 5 days, Norma, blank expiry), triple-activates submit while pending asserting exactly one POST /api/receipts, one new batch and one incoming movement with correct performer per role, and verifies first-revisit Stock (6 products / 3 need attention, /stock/14) and Today (bell 4, low-stock only sugar, flour removed; owner purchase banner intact) plus separate signed-out redirects on both viewports. Screenshots match m05 field order/full-width submit/active nav and desktop design tokens/sidebar, with in-test no-overflow assertion. Full verify in check-01 passed with exit 0.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1` (local logs)

- tests/e2e/receiving.spec.js
- npx playwright test tests/e2e/receiving.spec.js --project=dev -> 6 passed (9.2s)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/playwright-report/index.html
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/test-results/.last-run.json (status: passed)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/test-results/receiving-Employee-receive-b8cf6-t-stock-on-desktop-dev-only-dev/receiving-employee-desktop.png
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/test-results/receiving-Employee-receive-d3e43-nt-stock-on-mobile-dev-only-dev/receiving-employee-mobile.png
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/test-results/receiving-Owner-receives-f-3ae59-t-stock-on-desktop-dev-only-dev/receiving-owner-desktop.png
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/005-stock-receiving/runs/22813125607b4c83bc231c1bb95e8305/T005/attempt-1/npx/primary/test-results/receiving-Owner-receives-f-47da2-nt-stock-on-mobile-dev-only-dev/receiving-owner-mobile.png
- npx eslint tests/e2e/receiving.spec.js (clean)
- npx prettier --check tests/e2e/receiving.spec.js (clean)
