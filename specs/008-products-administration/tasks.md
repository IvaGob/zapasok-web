# Tasks — 008 Products Administration

## Phase 1 — Setup

**Maintainer decision · 2026-12-13** — The maintainer approved the [specification](spec.md), [plan](plan.md), all five tasks and the [provisional OpenAPI contract](../../docs/api/products.openapi.yaml) for mock-first MVP development with MSW. Backend agreement is pending and required before live integration.

## Phase 2 — Shared prerequisites

Use the existing shell, AuthProvider, guards, useApi, CSS Modules and tokens. No separate setup work or new dependencies. Use accessible Ukrainian controls and the design system plus Stock references at both widths.

For T002–T004, test each operation before wiring it through `src/api/productAdminEndpoints.js`, `src/api/client.js` and `src/api/mocks/productAdminHandlers.js`. Extend `tests/unit/productAdmin.test.js` and `tests/component/ProductsAdminPage.test.jsx` in each slice. Follow [submission outcomes](data-model.md#submission-outcomes). Test exact same-origin method/path targeting and near misses, Owner and CSRF enforcement, one pending submission, unchanged inventory and retained field values on rejection, uncertain outcomes without replay and read-only retry after confirmed success. Keep one client for mocks and live use.

## Phase 3 — US1 · Find active products (P1)

- [x] T001 [US1] Replace only the Owner `/products` placeholder in `src/routing/AppRouter.jsx` with `src/pages/ProductsAdminPage.jsx` and `src/pages/ProductsAdminPage.module.css`.
  - Prerequisites — Maintainer approval for mock-first implementation under the provisional contract.
  - Reuse `src/api/stockEndpoints.js` for active rows, trimmed case-insensitive partial name and exact category together, global totals, clearing, loading, empty catalog, no matches and read retry.
  - Test these states, hidden Employee navigation and redirects in `tests/component/ProductsAdminPage.test.jsx`.
  - Use [data-model.md — Product.id, Product.name, Product.category, Product.unit, Supplier.name](data-model.md#records).

**Independent check** — Owner sees matching names, categories, units and suppliers. Employee returns to Today and retains Stock reads. Signed-out access reaches login.

## Phase 4 — US2 · Create and edit products (P1)

- [x] T002 [US2] Build `src/pages/ProductForm.jsx` and connect Owner GET /api/suppliers and protected POST /api/products.
  - Prerequisites — T001.
  - Extend createMockInventory in `src/api/mocks/receiptHandlers.js` with isolated shared Stock and Purchase supplier fixtures reusable by Feature 009.
  - Register handlers in `src/api/mocks/browser.js` and `src/api/mocks/sessionFixture.js`.
  - Test unavailable suppliers, lookup denial, field correction and one valid 201 creating a zero-stock product visible in Stock and Receiving.
  - Bind [data-model.md — Product.id, Product.name, Product.category, Product.unit, Product.supplierId, Product.packageSize, Product.defaultShelfLifeDays, Product.dailyConsumption → Product.initialDailyConsumption](data-model.md#records) and [data-model.md — Supplier.id, Supplier.name, Supplier.phone, Supplier.deliveryDays, Supplier.deliveryNote](data-model.md#records).
- [x] T003 [US2] Prefill `src/pages/ProductForm.jsx` from the Stock summary and submit full protected PUT /api/products/{id}.
  - Prerequisites — T002.
  - Require a matching 200 summary.
  - Test unchanged values, zero consumption, omitted cleared shelf life, stale references and stocked unit and supplier edits.
  - Update shared summary and detail together per [shared effects](data-model.md#shared-effects).
  - Verify stable ID, balances, batches and movement history across Stock, Receiving, Shift and applicable Today and Purchase reads.

**Independent check** — Create with a valid supplier. Separately edit a seeded stocked product, refresh and compare identity, fields and history.

## Phase 5 — US3 · Archive products (P2)

- [x] T004 [US3] Add accessible confirmation by name with remaining balance in `src/pages/ProductsAdminPage.jsx`.
  - Prerequisites — T003.
  - Test cancellation, denied writes, lost response and empty 204 from protected DELETE /api/products/{id}.
  - Retain records and history even with stock.
  - In `src/api/mocks/productAdminHandlers.js` and affected inventory handlers exclude archived products from active counts, detail, selectors, Receipt and Shift targets, linked Today entries and Purchase groups and CSV.
  - Preserve unrelated fixtures.

**Independent check** — Cancel once, then archive a stocked fixture. Verify active detail is unavailable and retained quantities and movements are unchanged.

## Phase 6 — Integrated journey and regression

- [x] T005 Add `tests/e2e/products.spec.js` following [quickstart.md](quickstart.md).
  - Prerequisites — T004.
  - Cover authenticated Owner search, create, edit, archive and cross-page reads on desktop and mobile.
  - Verify role boundaries and Employee inventory access.
  - Inspect temporary screenshots, keyboard focus, error visibility and overflow.
  - Require Ralph’s independent `npm run verify` to pass for SC-001–003.

## Dependencies and implementation strategy

T001 → T002 → T003 → T004 → T005. Deliver the read-only catalog first, then complete the working MVP through T005. Shared files require sequential tasks. Within a slice, independent checks can run in parallel — filters and redirects for US1, form and HTTP tests for US2, confirmation and inventory tests for US3.

Use [staged verification](ralph.json). Agents run focused checks only. Ralph owns the full final run. Preserve existing tests and approved baselines. No new visual baselines, manifests, checkpoints, supplier administration, restoration or permanent deletion.
