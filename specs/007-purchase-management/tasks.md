# Purchase Management tasks

**Maintainer decision · 2026-12-12** — The maintainer approved the [specification](spec.md), [plan](plan.md), all five tasks and the [provisional contract](../../docs/api/purchase.openapi.yaml) for mock-first MVP development with MSW. Backend agreement remains pending. Both backend agreement and resolution of [Employee data exposure risks](research.md) are mandatory before live integration.

## Phase 1 · Protected reads

- [x] T001 Bind GET /api/purchase and GET /api/purchase/csv in `src/api/purchaseEndpoints.js` to AuthProvider’s protectedRequest in both modes.
  - Prerequisites — Maintainer approval for mock-first implementation as described above.
  - Start with `tests/unit/purchaseEndpoints.test.js`. Exercise session credentials, abort, redirect rejection, no-store, 401/403 and malformed successes. Preserve central session handling.
  - Validate JSON per [data-model.md](data-model.md) — `Plan.generatedAt`, `Plan.suppliersCount`, `Plan.itemsCount`, `Plan.suppliers`, `Supplier.supplierId`, `Supplier.supplierName`, `Supplier.phone`, `Supplier.deliveryDays`, `Supplier.items`, `Supplier.formattedMessage`, `Item.productId`, `Item.productName`, `Item.quantity`, `Item.unit`, `Item.urgent`.
  - Return original CSV bytes only for a 200 no-store text/csv attachment with valid UTF-8 and the contract header. Allow header-only exports. Reject error pages and invalid data.

## Phase 2 · Shared inventory

- [x] T002 Register `src/api/mocks/purchaseHandlers.js` in `src/api/mocks/browser.js` and `src/api/mocks/sessionFixture.js` against the current inventory partition.
  - Prerequisites — T001.
  - Test both GETs first in `tests/unit/purchaseHandlers.test.js`. Deny signed-out and Employee requests before reading inventory. Check Employee Today responses omit purchase fields.
  - Build ordered rows, messages and escaped CSV from one current fixture plan per request using shared products, supplier lookup and simple stock-dependent examples. No separate store or forecasting algorithm. Verify changes after confirmed receipt and shift closing, unchanged results after rejection, unrelated records and fresh-session isolation.

## Phase 3 · US1 Review recommendations securely (P1)

- [x] T003 [US1] Replace only the /purchase placeholder under RequireOwner in `src/routing/AppRouter.jsx` with `src/pages/PurchasePage.jsx` and `src/pages/PurchasePage.module.css`.
  - Prerequisites — T002.
  - Reuse Today navigation, shell and tokens. Follow d03/m07 in Ukrainian. Show supplied generation time, desktop totals and explanation, ordered supplier contacts, delivery days, exact quantities, localized units and textual urgency. Never recalculate recommendations.
  - In `tests/component/PurchasePage.test.jsx` verify multiple groups, fractional amounts, both redirects without purchase requests, loading, empty, invalid plan and manual retry. Abort on identity change or unmount, ignore stale results, clear restricted content on denial and retain central 401 behavior.

## Phase 4 · US2 Copy, export and print (P1)

- [x] T004 [US2] Add accessible native actions to `src/pages/PurchasePage.jsx` and `src/pages/PurchasePage.module.css` with tests in `tests/component/PurchaseActions.test.jsx`.
  - Prerequisites — T003.
  - Test per-card copy, first and changed desktop selection with read-only preview, and mobile copy-all in order with supplier labels and blank lines. Preserve exact messages and line breaks. Confirm clipboard success only after resolution.
  - Download only validated T001 bytes with a safe filename and revoke the object URL. Prevent repeated pending actions, abort on access loss and recheck the current Owner session before download. Test denied, invalid and stale exports, ignored late feedback and retryable copy/download failures. Print all displayed groups on desktop with controls and navigation hidden.

## Phase 5 · US3 Recover from interruptions (P2)

- [ ] T005 [US3] Exercise the integrated Owner journey and recovery in `tests/e2e/purchase.spec.js` using existing isolated Playwright fixtures.
  - Prerequisites — T004.
  - Sign in, follow Today, recover from a failed load in one retry, inspect urgency, copy and download. Verify an action failure leaves the list usable, Employee access is denied and session loss prevents a pending download. Check desktop print layout and mobile copy-all.

## Phase 6 · Final regression within T005

Compare temporary screenshots with d03 and m07 per [quickstart](quickstart.md). Preserve all tests and approved baselines. Add no manifests, checkpoints, baselines or dependencies. Agents run focused checks only. Ralph independently runs staged checks for T001–T004 and owns the single full `npm run verify` for T005. Completion requires that pass.

## Dependencies and MVP strategy

T001 → T002 → T003 (US1) → T004 (US2) → T005 (US3 and final regression). Deliver the readable list first, then actions and recovery verification. All five tasks form the MVP. No tasks run concurrently. Independent checks within stories can run in parallel using isolated fixtures — US1 Owner rendering and redirects, US2 clipboard and CSV, US3 load retry and session loss.
