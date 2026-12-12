
## T001 — 2026-12-12T16:21:29+00:00

Developer: T001 done (mock-first, per maintainer approval prerequisite): extended the exact protected POST allowlist in src/api/client.js from /api/receipts-only to a Set {/api/receipts, /api/shift-close} with no other client semantics changed, and created src/api/shiftEndpoints.js binding closeShift to POST /api/shift-close with protectedWrite:true, credentials:include, redirect:error, and signal passthrough. The endpoint encodes Submission.items verbatim (explicit zeros preserved, no local availability/defaulting validation), strictly decodes the 200 Confirmation (closedAt calendar-valid with TZ, performedBy well-formed non-empty string, processedItemsCount === items.length, spoiledItemsCount === count of spoiledQuantity>0) treating any malformed/inconsistent success as a decode ApiError after exactly one POST (uncertain outcome, never retried), and maps 422 VALIDATION_FAILED fieldErrors to indexed items[<n>].productId|usedQuantity|spoiledQuantity errors bounded by submitted length with generic fallback otherwise. Reuses Feature 005 protectedRequest semantics in both modes: same-session CSRF proof fetched before dispatch, no dispatch on proof failure/abort, caller CSRF header stripped, 401 onUnauthorized, 403 CSRF_REJECTED discards only the used proof for an explicit later call, receipts behavior unchanged. Focused verification: 5 unit test files / 306 tests pass (shiftEndpoints, receiptEndpoints, client, client.http, authEndpoints.http) with ESLINT_EXIT:0 and PRETTIER_EXIT:0 recorded in the evidence logs. Backend agreement on the contract remains pending for live use (informational only, not a T001 blocker under the mock-first approval). Full project verification left to Ralph; no commits made and no owner files (tasks/progress/approved docs) touched.

Reviewer: Exact protected POST allowlist extended to {/api/receipts, /api/shift-close} with no other client semantics changed; closeShift binds POST /api/shift-close with protectedWrite, credentials via client, redirect:error and signal passthrough, encodes Submission.items verbatim and strictly validates the 200 Confirmation (closedAt with timezone/calendar validity, performedBy, processedItemsCount===items.length, spoiledItemsCount===positive-spoilage count), treating malformed/inconsistent success as a single-POST decode/uncertain error with no retry. Indexed 422 VALIDATION_FAILED fields are bounded by submitted length with generic fallback; 401 invalidation and 403 CSRF_REJECTED proof-discard (explicit later call only) are preserved, receipts unchanged, and protection is not widened to other methods/paths. Maintainer mock-first approval is documented in specs/006-shift-closing/tasks.md; backend agreement correctly noted as pending for live use only. Scope is limited to the three T001 files with no owner-file, security, or accessibility defects at this API layer.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/006-shift-closing/runs/5066d16a1fda48cb955b7bbe99fb2a6e/T001/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/006-shift-closing/runs/5066d16a1fda48cb955b7bbe99fb2a6e/T001/attempt-1/test.log
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/006-shift-closing/runs/5066d16a1fda48cb955b7bbe99fb2a6e/T001/attempt-1/lint.log
- src/api/client.js
- src/api/shiftEndpoints.js
- tests/unit/shiftEndpoints.test.js

## T002 — 2026-12-12T16:35:21+00:00

Developer: Implemented POST /api/shift-close mock handler with atomic staging, FEFO usage-before-spoilage allocation, per-batch movements, list/detail/Today consistency, and Employee redaction preserved via shared inventory. Registered it in the existing inventory partition and browser session routes. Updated the bootstrap handler-list expectation and removed an unused test helper flagged by ESLint. Full project verification left to Ralph per instructions.

Reviewer: Shift-close mock handler added and registered in the shared inventory partition via session fixture and browser mock bootstrap. Verified authentication/authorization/CSRF/body validation ordering, atomic rejection without mutation, FEFO usage-before-spoilage allocation, per-batch movements, list/detail/Today consistency, Employee redaction, receipt preservation, and test isolation. Existing-row recommendedOrderQuantity non-recomputation and unchanged expiring/use-first derivations mirror approved receipt-fixture precedent; no approved formula or directive contradicts them.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/006-shift-closing/runs/5b5343901906473c961313d85446d5ec/T002/attempt-1` (local logs)

- npx vitest run tests/unit/shiftHandlers.test.js — 13 passed
- Focused regression: shiftHandlers + receiptHandlers + shiftEndpoints + sessionFixture + mockBootstrap — 5 files, 71 tests passed
- ESLint on touched files — LINT_OK
- npm run build — passed (142 modules transformed)
- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/006-shift-closing/runs/5b5343901906473c961313d85446d5ec/T002/attempt-1/focused-verification.log
