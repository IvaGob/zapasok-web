# Implementation Plan: Products Administration

**Branch** `008-products-administration` · **Date** 2026-12-12 · [Specification](spec.md)

## Summary

Replace the Owner placeholder at `/products` with an active catalog, one create/edit form and named archive confirmation. Reuse Stock reads and the [provisional contract](../../docs/api/products.openapi.yaml). Keep supplier administration, restoration, permanent deletion and archived browsing out of scope.

## Technical Context

React 19, JavaScript/JSX, Vite, React Router and existing AuthProvider/useApi in desktop and mobile browsers. Use the same credentialed Fetch client in mock and live modes. MSW owns isolated in-memory fixtures in development and tests. The backend owns persistence, business validation and forecasts. Load suppliers on form entry and prefill from summaries without per-row requests. No new dependencies.

## Constitution Check

- **Before research** — I, II, IV, VII and VIII align with the scoped specification, existing guards and [design index](../../docs/design/index.md). Use the design system and desktop/mobile Stock references because administration exports are absent. Implementation follows separately approved tasks.
- **After design** — V and VI are covered by isolated HTTP mocks and staged verification. III and VI use the explicit Feature 008 exception for provisional mock-first work. The [contract notes](contracts/README.md) record the live integration boundary. No backend approval is claimed. No architecture or original document changes.

## Project Structure

### Documentation (this feature)

[Research](research.md) records backend evidence. [Data model](data-model.md) defines state and outcomes. [Quickstart](quickstart.md) covers verification.

### Source Code (repository root)

Use `src/routing/AppRouter.jsx`, `src/pages/ProductsAdminPage.jsx` and a focused product form with CSS Modules. Keep endpoint adapters in `src/api/`, shared fixtures and handlers in `src/api/mocks/`, and checks in `tests/{unit,component,e2e}/`.

## Five implementation tasks

| Task | Deliverable and acceptance | Verification |
| --- | --- | --- |
| T001 · Catalog | FR-001/002/007. Render inside RequireOwner and AppLayout, excluding only this additional path from placeholder mapping. Reuse Stock endpoints, trimmed name search, category, global totals and separate loading, empty, no-match and read-error states. Show name, category, unit and supplier in responsive rows. | Component tests for filters, retry, both redirects and hidden Employee navigation. |
| T002 · Create | FR-001/003/005–007. Add Owner supplier lookup, shared supplier fixture, protected POST and isolated MSW creation. Build the Ukrainian form and shared submission handling. Show the confirmed zero-stock product in Stock and Receiving. | Test role/CSRF denial, Employee reads, exact client targeting, duplicate taps, field correction, zero values and failed refresh. |
| T003 · Edit | FR-003/005–007. Add protected full PUT to the same form and inventory. Preserve identity and untouched values. Allow unit and supplier changes and clearing shelf life. Handle stale references and uncertain saves. | Test stocked edits, unchanged batches, movements and balances, shared views and no automatic resend. Build and run broader inventory tests. |
| T004 · Archive | FR-001/004–007. Add protected DELETE after accessible confirmation showing name and remaining balance. Exclude archived records from active reads and operations. Preserve history. | Test cancellation, denial, empty 204 success, lost response and cross-page visibility including Purchase export. |
| T005 · Integration | SC-001–003. Exercise the authenticated Owner journey and role boundaries at desktop and mobile sizes. Inspect temporary screenshots for readability, focus, accessible errors and overflow. | Playwright journey, affected flows and full `npm run verify`. Preserve existing tests and approved baselines. |

Use Ralph’s existing staged profile with routine lint and format checks, targeted task checks, broader integration checks and T005 as final. No controller changes, manual checkpoints, new visual baselines or manifests.

## Complexity Tracking

Only the documented approval timing exception applies. Mock development can proceed against provisional shapes while backend agreement remains mandatory before live integration.
