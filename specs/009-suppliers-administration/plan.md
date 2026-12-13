# Implementation Plan: Suppliers Administration

**Branch** `009-suppliers-administration` · **Date** 2026-12-13 · [Specification](spec.md) · [Approved for mock-first MVP development](tasks.md#phase-1--setup)

## Summary

Complete the existing Owner-only directory in five vertical slices. Reuse the Products lookup, protected submission lifecycle and shared inventory. Each write slice delivers only its own endpoint, mock behavior, UI and focused tests. No search, filtering, restoration, hard deletion, cascading changes, reassignment or live integration.

## Technical Context

React 19, JavaScript/JSX, Vite and React Router 8 in the existing desktop/mobile SPA. Reuse AuthProvider, useAuth, guards, shell, CSS Modules and tokens. Keep one credentialed Fetch client for both modes. MSW uses isolated in-memory inventories. No new dependencies, store or generic CRUD layer. One directory read per load, one pending submission, no write replay. Use Vitest, Testing Library and Playwright.

## Constitution Check

Before research and after design, principles I–VIII pass for planning with the explicit mock-first exception to III. The [spec](spec.md) bounds scope, diagrams preserve role boundaries, and the design index directs missing screens to the design system. [Contracts](contracts/README.md) precede implementation. Provisional mocks are authorized, backend agreement is outstanding and live work remains blocked. Existing implementation prerequisites and Ralph ownership of task status remain unchanged.

## Project Structure

### Documentation (this feature)

[Research](research.md) records backend differences. [Data model](data-model.md) defines validation and transitions. [Quickstart](quickstart.md) defines checks. The only new wire contract is [supplier writes](../../docs/api/suppliers.openapi.yaml).

### Source Code (repository root)

Use `src/routing`, `src/pages`, `src/api` and `src/api/mocks` with corresponding `tests/unit`, `tests/component` and `tests/e2e` coverage. Paths below are relative to these directories. Reuse `ProductsAdminPage.jsx`, its CSS Module, `ProductForm.jsx` and `src/styles/tokens.css` as references. Consult the design system in `docs/design/index.md`. No dedicated supplier screens exist.

## Five implementation tasks

**T001 — Active supplier directory (FR-001, 002, 008).** In AppRouter.jsx replace only the suppliers placeholder under RequireOwner, excluding it from fallback generation. Keep routes.js and navigation. Build SuppliersAdminPage.jsx and its CSS Module using productAdminEndpoints.js listSuppliers and the existing GET handler. Render all four fields in ID order with accessible Ukrainian loading, empty and retry states. Test both layouts, malformed reads, role redirects, hidden links and direct API denial in SuppliersAdminPage.test.jsx and AppRouter.test.jsx.

**T002 — Supplier creation (FR-003, 004, 006–008).** Add SupplierForm.jsx, supplierAdminEndpoints.js and supplierAdminHandlers.js following productAdminHandlers.js. Register with sessionFixture.js using its existing inventory. Enable only POST /api/suppliers in client.js and browser.js. Reuse the supplier decoder and Products submission pattern. Test required fields, exact limits, optional note, 201, 422 field mapping, cancellation, focus, duplicate prevention and new Products choices in supplierAdmin.test.js and the page tests.

**T003 — Supplier editing (FR-003, 004, 006–008).** Extend the same files only for PUT /api/suppliers/{id}. Prefill from the row, send full details, omit cleared note and verify returned identity. Update linked summary names and detail projections, including receiptHandlers.js first-receipt fallback. Check purchaseHandlers.js reads the current directory. Test prefill, clearing, stale 404, rejection, uncertain response and confirmed save with failed reload. Verify Products, Stock, Receiving and Purchase on subsequent reads with unchanged inventory history.

**T004 — Supplier archival and conflict handling (FR-005–008).** Add only bodyless DELETE /api/suppliers/{id}. Follow Products confirmation and focus handling. Name the supplier, focus cancel initially and restore the trigger or directory heading after removal. Decide at the service boundary using current active links. Filter archived IDs through mockSuppliers for GET, Purchase and both product writes. Test cancel, 204 for unused and archived-only links, 409 for active links including zero stock and late links, missing records, unchanged rejected state and preserved history.

**T005 — Integrated journey and final regression (SC-001–005).** Model suppliers.spec.js on products.spec.js. Exercise authenticated Owner management and linked refusal, verify shared reads and role boundaries, inspect temporary desktop/mobile screenshots and run the final staged gate described in [quickstart](quickstart.md).

For T002–T004 test each added method in client.test.js or client.http.test.js and supplierAdmin.test.js. Permit only exact same-origin paths and canonical positive safe IDs, rejecting query, fragment, extra segments and wrong methods. Preserve credentials, CSRF, central 401 handling and independent Owner checks. Exercise 403, pending, rejection and uncertainty per [data model](data-model.md). Keep focus restoration and Ukrainian feedback consistent across actions.
