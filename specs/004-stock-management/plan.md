# Implementation Plan: Stock Management

**Branch**: `004-stock-management` | **Date**: 2026-12-11 | **Spec**: [Stock MVP](spec.md)

## Summary

Replace the two shared Stock placeholders with a searchable overview and read-only product details. Use the existing product reads through protected requests and contract-backed MSW. Keep calculations, matching, classification and order on the service. Exclude writes, pagination, sorting controls and changes to other workflows.

## Technical Context

- React 19, JavaScript/JSX, Router 8, Vite, CSS Modules and existing tokens. Two desktop/mobile pages with local request state only. No new dependencies or persistence.
- Keep RequireAuth, AppLayout, AuthProvider and Owner guards. Follow Today’s endpoint factory with `useAuth().protectedRequest`, no-store GETs and existing decoding and session conventions.
- Key results by current search/category or ID and retry attempt. Abort the previous effect on change or unmount, ignore inactive completions including errors and suppress abort feedback. Never render a previous key’s data while loading. Retry the exact request.
- Use [d02, m03, m04 and the design system](../../docs/design/index.md). Prioritize legible Ukrainian labels, keyboard navigation and usable touch controls. Use the existing shell on desktop with m04’s hierarchy.

## Constitution Check

**Before research** — Planning fits I–VIII. The spec defines the read-only boundary. Preserve architecture, authentication, original documentation and approved baselines. Design the contract before handlers or UI.

**After design** — The [provisional contract](../../docs/api/stock.openapi.yaml) supports the requested mock-first workflow. No backend approval is recorded. The [maintainer decision](tasks.md#phase-1--setup) covers this plan and MSW development. Resolve [integration differences](contracts/README.md) with the backend team before live use. No new intermediate checkpoints or controller changes.

## Project Structure

### Documentation (this feature)

[Research](research.md) · [Data model](data-model.md) · [Contract notes](contracts/README.md) · [Validation guide](quickstart.md)

### Source Code (repository root)

Keep reads in `src/api/stockEndpoints.js` and fixtures/handlers in `src/api/mocks/`. Register StockPage and ProductPage in `src/routing/AppRouter.jsx` under existing shared routes. Colocate pages and CSS Modules in `src/pages/`. Share only repeated Stock display mappings. Use `tests/unit/`, `tests/component/` and `tests/e2e/`.

## Five implementation tasks

1. **Protected reads and mocks (FR-001–007).** Implement both contract operations, query encoding, safe ID handling and response mapping. Register session-aware MSW handlers in existing mock mode only. Test populated, empty, invalid, unauthorized, forbidden, missing, malformed and failed responses with Vitest.
2. **Responsive overview (FR-001–003, 007–008).** Render counts, desktop table and shown/total, mobile linked rows, all status labels and desktop receive shortcut. Include loading, empty, denial and retry. Test units, dates, zero, unavailable values and both roles with Testing Library.
3. **Search and categories (FR-004, 007–008).** Combine name and one reachable category, omit empty search and «Усі», retain search when clearing category. Test combined requests, unchanged counts, no matches, clearing, retry and delayed success/error races.
4. **Product details (FR-005–008).** Support linked and direct entry, supplier and measures, FEFO batches with CSS bars, recent movements and back link. Stack sections on mobile and use available desktop width. Test ID changes, independent empty sections, warnings, missing product, denial and retry.
5. **Journey and regression (SC-001–004).** Exercise signed-in search → category → detail → «Склад» for both roles and layouts in Playwright. Verify anonymous, expired and Owner-only routing. Preserve direct-entry coverage for product 42 with deterministic data and meaningful product assertions. Inspect temporary screenshots and run full `npm run verify`.

Use Ralph’s existing staged profile with focused checks per task and broader routing and integration checks as pages connect. Preserve existing test coverage and baselines. No new visual snapshots, manifests or adoption steps.
