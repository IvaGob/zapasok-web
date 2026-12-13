# Tasks — 009 Suppliers Administration

## Phase 1 — Setup

**Maintainer decision · 2026-12-13** — The maintainer approved the [specification](spec.md), [plan](plan.md), all five tasks and the [provisional API contract](../../docs/api/suppliers.openapi.yaml) for mock-first MVP development using MSW. Backend agreement remains pending and mandatory before live integration. See [research](research.md) for contract differences.

## Phase 2 — Shared prerequisites

Reuse the shell, AuthProvider, guards, CSS Modules, tokens and accessible Ukrainian Products conventions. For T002–T004 start each operation with focused tests in `tests/unit/supplierAdmin.test.js`, `tests/component/SuppliersAdminPage.test.jsx`, `tests/unit/client.test.js` and `tests/unit/client.http.test.js`. Extend only that operation in `src/api/supplierAdminEndpoints.js`, `src/api/client.js`, `src/api/mocks/browser.js` and `src/api/mocks/supplierAdminHandlers.js`.

Use one credentialed client. Test exact same-origin method/path matching and near misses, canonical IDs, Owner/session/CSRF checks and one pending submission. Follow [submission outcomes](data-model.md#supplier-data-and-transitions). Preserve drafts and shared data on rejection, require fresh review after uncertainty, never replay writes and retry only reads after confirmed success. Restore keyboard focus on close.

## Phase 3 — US1 · Review active suppliers (P1)

- [ ] T001 [US1] Replace only the Owner /suppliers placeholder in `src/routing/AppRouter.jsx` with `src/pages/SuppliersAdminPage.jsx` and `src/pages/SuppliersAdminPage.module.css`.
  - Prerequisites — Maintainer approval for mock-first work as described above.
  - Follow `src/pages/ProductsAdminPage.jsx` and `src/pages/ProductsAdminPage.module.css`. Reuse listSuppliers in `src/api/productAdminEndpoints.js` and GET in `src/api/mocks/productAdminHandlers.js`. Show all four fields ordered by [Supplier.id](data-model.md#supplier-data-and-transitions) ascending, without search or filters.
  - Test in `tests/component/SuppliersAdminPage.test.jsx`, `tests/component/AppRouter.test.jsx` and `tests/unit/productAdmin.test.js`. Verify active-only desktop/mobile results, loading, empty, malformed/error and retry. Confirm hidden Employee navigation, redirect to Today, retained Stock access, signed-out login and direct API denial.

## Phase 4 — US2 · Add and correct supplier details (P1)

- [ ] T002 [US2] Add creation in `src/pages/SupplierForm.jsx` and `src/pages/SuppliersAdminPage.jsx` with only POST /api/suppliers through the Phase 2 files.
  - Prerequisites — T001.
  - Follow `src/pages/ProductForm.jsx` and Products submission behavior. Reuse the [Feature 008 supplier item](../../docs/api/products.openapi.yaml) and decoder. Register handlers in `src/api/mocks/sessionFixture.js` against the existing `src/api/mocks/receiptHandlers.js` inventory, fresh per test. Allocate [Supplier.id](data-model.md#supplier-data-and-transitions) without a second store.
  - Test boundaries for [Supplier.name](data-model.md#supplier-data-and-transitions), [Supplier.phone](data-model.md#supplier-data-and-transitions), [Supplier.deliveryDays](data-model.md#supplier-data-and-transitions) and [Supplier.deliveryNote](data-model.md#supplier-data-and-transitions). Verify cancel, 422 field correction, form errors and one 201 result visible in Products choices on reload.

- [ ] T003 [US2] Prefill `src/pages/SupplierForm.jsx` from `src/pages/SuppliersAdminPage.jsx` and add full PUT /api/suppliers/{id} through the Phase 2 files.
  - Prerequisites — T002.
  - Verify matching 200 identity, omitted cleared note, stale 404, failed refresh and uncertain response. Synchronize linked product summaries and details, including first receipt fallback in `src/api/mocks/receiptHandlers.js`. Check `src/api/mocks/purchaseHandlers.js` reads current suppliers.
  - Test next reads in `tests/unit/receiptHandlers.test.js`, `tests/unit/purchaseHandlers.test.js` and Phase 2 tests. Verify Products, Stock, Receiving and Purchase reflect edits while Employee access, product links, balances, batches and movement history remain intact.

## Phase 5 — US3 · Retire suppliers safely (P1)

- [ ] T004 [US3] Add named confirmation in `src/pages/SuppliersAdminPage.jsx` and bodyless DELETE /api/suppliers/{id} through the Phase 2 files.
  - Prerequisites — T003.
  - Focus cancel initially, then the opener or directory heading if removed. Decide in the service at submission. Retain records and archived IDs in `src/api/mocks/receiptHandlers.js`. Use mockSuppliers for active reads and both product writes in `src/api/mocks/productAdminHandlers.js` and Purchase reads in `src/api/mocks/purchaseHandlers.js`.
  - Extend Phase 2 tests, `tests/unit/productAdmin.test.js` and `tests/unit/purchaseHandlers.test.js`. Verify cancel, 404, 204 for unused and archived-only links, preserved history and exclusion from choices. Explain 409 SUPPLIER_HAS_ACTIVE_PRODUCTS for any active link including zero stock or a late assignment. Assert unchanged data without cascade or reassignment.

## Phase 6 — Integrated journey and final regression

- [ ] T005 Exercise the authenticated Owner journey in `tests/e2e/suppliers.spec.js` following `tests/e2e/products.spec.js` and [quickstart](quickstart.md#browser-journey).
  - Prerequisites — T004.
  - Verify create, edit, note clearing, shared reads, blocked and successful archival, focus and role boundaries. Inspect temporary desktop/mobile screenshots. Preserve existing tests, baselines and manifests. Run only the focused journey as Developer. Ralph independently runs the full `npm run verify` once.

## Dependencies and implementation strategy

US1 T001 → US2 T002 → T003 → US3 T004 → T005. Deliver the directory first, then each protected action with its tests. Shared files require sequential tasks. Independent checks can run in parallel within each story using isolated fixtures, pairing route and lookup tests for US1, form and client tests for US2, and dialog and handler tests for US3. [Ralph](ralph.json) applies the [staged checks](quickstart.md#staged-verification).
