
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

## T003 — 2026-12-12T16:47:39+00:00

Developer: Repaired attempt-1 validation failure in tests/component/UnauthorizedRouting.test.jsx: added a vi.mock stub for src/pages/ShiftClosePage.jsx mirroring the existing PasswordChanged probe fixture (renders Закриття зміни heading + RequestProbe with no fetch), restoring the suite’s /shift probe expectations without weakening assertions or touching production code. Preserved attempt-1 implementation: protected /shift route in AppRouter, ShiftClosePage.jsx + ShiftClosePage.module.css using unfiltered Stock list, current date/operator, accessible Ukrainian paired Використано/Зіпсовано inputs, blank-vs-explicit-zero semantics, comma decimals, invalid rejection, filled/spoiled counts, and no submit POST (T004).

Reviewer: Protected /shift route, ShiftClosePage draft UI (unfiltered Stock list, date/operator subtitle, accessible Ukrainian used/spoiled paired inputs, blank-vs-explicit-zero, comma decimals, invalid rejection, filled/spoiled counts, no POST per T003/T004 split) and required tests match data-model Row/Submission and FR-001/FR-002; UnauthorizedRouting stub repair restores probe without weakening assertions. Informational: mobile column headings are hidden below 768px per existing StockPage pattern (inputs remain programmatically labeled); visual screenshot conformance to m06 mobile headings is deferred to the T005 checkpoint.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/006-shift-closing/runs/2fa26cb9d352481aadfb98f8e5bb8536/T003/attempt-2` (local logs)

- .sdd/logs/006-shift-closing/runs/2fa26cb9d352481aadfb98f8e5bb8536/T003/attempt-2/check-01-focused.log: npm run test:unit -- tests/component/ShiftClosePage.test.jsx tests/component/AppRouter.test.jsx tests/component/UnauthorizedRouting.test.jsx -> 3 test files, 59/59 tests passed
- .sdd/logs/006-shift-closing/runs/2fa26cb9d352481aadfb98f8e5bb8536/T003/attempt-2/check-02-lint.log: npm run lint -> clean
- .sdd/logs/006-shift-closing/runs/2fa26cb9d352481aadfb98f8e5bb8536/T003/attempt-2/check-03-format.log: npm run format:check -> All matched files use Prettier code style
- .sdd/logs/006-shift-closing/runs/2fa26cb9d352481aadfb98f8e5bb8536/T003/attempt-2/evidence-summary.txt

## T004 — 2026-12-12T17:02:49+00:00

Developer: Connected Зберегти зміну to T001 shift endpoint with lock before proof, frozen ordered items, indexed 422 mapping across omitted rows with combined excess explanation, form-level unindexed errors, preservation until confirmed success, read-only refresh retry, uncertain handling blocking replay with Stock/history guidance, and stale-session ignoring. Fixed CSRF-retry test assertion and formatted touched files.

Reviewer: Save is wired to T001 with synchronous lock before proof, frozen ordered items, product-ID indexed 422 mapping across omitted rows with combined-excess explanation, form-level unindexed errors, draft preserved until confirmed success, read-only refresh retry, uncertain outcomes blocking replay, and stale-session results ignored. Independent verification passed; note movement history is directed via text with a link to /stock (no standalone history route exists; history is shown on product detail).

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/006-shift-closing/runs/519ae7ac795b4d0e86790f62315b52b1/T004/attempt-1` (local logs)

- .sdd/logs/006-shift-closing/runs/519ae7ac795b4d0e86790f62315b52b1/T004/attempt-1/shift-save-test.log (Vitest 2 files, 18 passed)
- .sdd/logs/006-shift-closing/runs/519ae7ac795b4d0e86790f62315b52b1/T004/attempt-1/lint.log (ESLint exit 0)
- .sdd/logs/006-shift-closing/runs/519ae7ac795b4d0e86790f62315b52b1/T004/attempt-1/prettier.log (Prettier check exit 0 after write)

## T005 — 2026-12-12T17:35:16+00:00

Developer: Completed authenticated @dev-only shift-closing journey including isolated seeded 5 л to 3 л scenario (1,5 л used, 0,5 л spoiled) for Employee and Owner on desktop and mobile, with fresh Stock/detail/history/Today verification and screenshot inspection against m06.

Reviewer: T005 authenticated @dev-only shift journey in tests/e2e/shift.spec.js covers signed-out redirect on desktop/mobile, Employee/Owner mixed save (18→16) and isolated seeded 5→3 scenario on both sizes, single POST under triple-click, confirmation counts, fresh Stock/detail batches/USED+SPOILED history/Today alerts and Shift revisit. Mock seed support is narrowly scoped to MSW, browser-only, once per isolated partition and guarded to the shift-5l seed; no manifests/baselines/checkpoints added. Screenshots inspected against m06/desktop shell: readable, no overflow/overlap, spoiled >0 tint present.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/006-shift-closing/runs/6e2110c4688f4efe97b2ae35c911296a/T005/attempt-2` (local logs)

- npx playwright test tests/e2e/shift.spec.js --project=dev: 10 passed (2 signed-out, 4 mixed 18→16, 4 seeded 5→3) in 15.3s; log .sdd/logs/006-shift-closing/runs/6e2110c4688f4efe97b2ae35c911296a/T005/attempt-2/playwright-shift-dev.log
- npx eslint --max-warnings 0 src/api/mocks/browser.js src/api/mocks/sessionFixture.js tests/e2e/shift.spec.js: exit 0
- npx prettier --check src/api/mocks/browser.js src/api/mocks/sessionFixture.js tests/e2e/shift.spec.js: All matched files use Prettier code style
- test-results/shift-Employee-seeded-5l-t-c1622-reshold-on-desktop-dev-only-dev/shift-5l-employee-desktop.png
- test-results/shift-Employee-seeded-5l-t-c4b85-hreshold-on-mobile-dev-only-dev/shift-5l-employee-mobile.png
- test-results/shift-Owner-seeded-5l-to-3-723c9-reshold-on-desktop-dev-only-dev/shift-5l-owner-desktop.png
- test-results/shift-Owner-seeded-5l-to-3-3bfac-hreshold-on-mobile-dev-only-dev/shift-5l-owner-mobile.png
- Copies in .sdd/logs/006-shift-closing/runs/6e2110c4688f4efe97b2ae35c911296a/T005/attempt-2/screenshots/
- Visual inspection vs docs/design/screens/m06_zakryttia_zminy 1.png: readable, no overflow/overlap; spoiled tint, summary and submit match design
