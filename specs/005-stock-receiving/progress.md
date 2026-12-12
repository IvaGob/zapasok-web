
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
