
## T001 — 2026-12-12T01:30:37+00:00

Developer: Gated receipt 422 override on shared isRecognizedAuthProblem (extracted from mapAuthError) so malformed problem envelopes fall back to generic mapping; added malformed-envelope tests (status/type/title/detail/retry) preserving no-retry behavior. Preserved attempt-2 protected POST /api/receipts implementation.

Reviewer: Protected POST /api/receipts is opt-in only (exact method+path, caller CSRF stripped), proof is acquired same-session before dispatch with credentials included, redirects rejected, cancellation/session changes respected, mutation never retried, and rejected proof is discarded for a future explicit action. 201 confirmation is strictly decoded (productId/batchId/movementId/newStock/daysRemaining/status) and 422 field codes are decoded to Ukrainian messages without relaxing auth filtering (malformed envelopes fall back to generic mapping). AuthProvider protectedRequest wiring matches the established Stock/Product/Today pattern; 401 behavior preserved. Maintainer mock-first approval is recorded in tasks.md, so no new approval decision is required in this phase.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3` (local logs)

- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/regression-tests.log: 274 targeted tests passed (receiptEndpoints, client, client.http, authEndpoints.http)
- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/lint.log: lint exit 0
- .sdd/logs/005-stock-receiving/runs/705d68662b7e4f7695c54fae453daa3d/T001/attempt-3/format.log: format check exit 0
