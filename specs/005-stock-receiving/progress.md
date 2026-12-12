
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
