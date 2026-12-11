# Tasks for Stock Management

## Phase 1 · Setup

Use the [spec](spec.md), [plan](plan.md), [research](research.md) and [contract notes](contracts/README.md). Reuse the existing stack without new dependencies.

**Maintainer decision · 2026-12-11** — The maintainer approved the specification, plan, all five tasks and [provisional frontend contract](../../docs/api/stock.openapi.yaml) for mock-first MVP development using MSW. Backend agreement is pending and required before live integration.

## Phase 2 · Shared foundation

- [x] T001 Implement protected GETs for `/api/products` and `/api/products/{id}` in `src/api/stockEndpoints.js` and session-aware MSW handlers in `src/api/mocks/stockHandlers.js`. Register via `src/api/mocks/browser.js` and `src/api/mocks/sessionFixture.js`, preserving query strings and the existing development-only gate.
  - Prerequisites — Maintainer approval for mock-first work recorded above. Backend agreement is required only before live integration.
  - Test both reads in `tests/unit/stockEndpoints.test.js` with populated and empty fixtures, product 42, invalid parameters, malformed or mismatched data, cancellation and representative 401/403/404/500 responses. Use AuthProvider’s protected request, session invalidation and caller signals. Simulate matching only in MSW. Keep all inventory calculations, classification and ordering server-side.
  - Validate the [data model](data-model.md) and linked wire types for these fields.
    - `ProductSummaryRs.id`, `ProductSummaryRs.name`, `ProductSummaryRs.category`, `ProductSummaryRs.unit`, `ProductSummaryRs.supplierId`, `ProductSummaryRs.supplierName`, `ProductSummaryRs.defaultShelfLifeDays`, `ProductSummaryRs.packageSize`, `ProductSummaryRs.currentStock`, `ProductSummaryRs.dailyConsumption`, `ProductSummaryRs.daysRemaining`, `ProductSummaryRs.nearestExpiryDate`, `ProductSummaryRs.status`.
    - `ProductListRs.totalCount`, `ProductListRs.attentionCount`, `ProductListRs.items`.
    - `ProductSupplierInfo.id`, `ProductSupplierInfo.name`, `ProductSupplierInfo.deliveryDays`.
    - `BatchItemRs.id`, `BatchItemRs.receivedDate`, `BatchItemRs.expiryDate`, `BatchItemRs.remainingQuantity`, `BatchItemRs.initialQuantity`, `BatchItemRs.status`.
    - `StockMovementItemRs.id`, `StockMovementItemRs.type`, `StockMovementItemRs.quantity`, `StockMovementItemRs.createdAt`, `StockMovementItemRs.performedBy`.
    - `ProductDetailRs.id`, `ProductDetailRs.name`, `ProductDetailRs.category`, `ProductDetailRs.unit`, `ProductDetailRs.defaultShelfLifeDays`, `ProductDetailRs.packageSize`, `ProductDetailRs.supplier`, `ProductDetailRs.currentStock`, `ProductDetailRs.dailyConsumption`, `ProductDetailRs.daysRemaining`, `ProductDetailRs.status`, `ProductDetailRs.batches`, `ProductDetailRs.recentMovements`.

## Phase 3 · US1 · Check stock at a glance (P1)

- [x] T002 [US1] Replace the shared `/stock` placeholder in `src/routing/AppRouter.jsx` with `src/pages/StockPage.jsx` and `src/pages/StockPage.module.css`. Follow d02 and m03 for counts, desktop table and shown/total, mobile rows, accessible detail links and desktop «Надходження». Reuse the shell, guards and tokens.
  - Prerequisites — T001.
  - In `tests/component/StockPage.test.jsx` verify both roles, Ukrainian measures, all five named statuses, zero and unavailable values, loading, empty inventory, denial and retry. Check against [data-model.md](data-model.md) for `ProductListRs.totalCount`, `ProductListRs.attentionCount` and `ProductListRs.items`.

## Phase 4 · US2 · Find a product (P1)

- [x] T003 [US2] Add accessible name search and all category choices to `src/pages/StockPage.jsx` and `src/pages/StockPage.module.css`. Request combined filters, omit blank search and «Усі», preserve global counts and display returned rows in order. Abort obsolete reads and ignore stale successes and errors.
  - Prerequisites — T002.
  - In `tests/component/StockSearch.test.jsx` verify combined requests, «Усі» retaining search, no matches, clearing, retry with the same filters and rapid changes. Use service results directly without client matching.

## Phase 5 · US3 · Inspect a product (P1)

- [x] T004 [US3] Wire shared `/stock/:id` in `src/routing/AppRouter.jsx` to `src/pages/ProductPage.jsx` and `src/pages/ProductPage.module.css`. Adapt m04 to desktop. Show supplier, measures, FEFO batches with dated warnings, text and CSS balance bars, recent movements and «Склад». Use [data-model.md](data-model.md) for `ProductDetailRs.supplier`, `ProductDetailRs.batches` and `ProductDetailRs.recentMovements`.
  - Prerequisites — T003.
  - In `tests/component/ProductPage.test.jsx` verify linked and direct entry, localized details and supplied order, independent empty sections, loading, 403, missing product by HTTP 404, retry and return. Abort on ID change or unmount and test late success and failure. Preserve existing product 42 and route guard coverage.

## Phase 6 · Browser journey and regression

- [ ] T005 Cover sign-in → «Склад» → search and category → product → «Склад» in `tests/e2e/stock.spec.js` for Employee and Owner on desktop and mobile. Confirm counts, filtered rows, earliest batch and movements. Verify signed-out and expired redirects, hidden Employee admin links and Owner-only route restrictions using existing tests where covered.
  - Prerequisites — T004.
  - Follow [quickstart.md](quickstart.md) for temporary visual inspection against d02, m03 and m04. Preserve existing tests and approved baselines. Add no baselines, manifests or approval checkpoints. Completion requires Ralph’s independent `npm run verify` to pass.

## Dependencies and implementation strategy

Ralph runs T001 → T002 (US1) → T003 (US2) → T004 (US3) → T005. Deliver the overview first, then complete all three stories for the read-only MVP. Exclude writes, pagination and sorting controls.

Within each story, test design can proceed alongside layout work (US1 status fixtures, US2 delayed responses, US3 batch and movement fixtures). Keep one active task. Write focused tests with each slice and use temporary screenshots for UI inspection. Agents run only necessary focused checks and report evidence. Leave independent verification and the final full suite to Ralph via [ralph.json](ralph.json).
