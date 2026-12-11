# Implementation Plan: Today Dashboard

**Feature** `003-today-dashboard` · **Date** 2026-12-11 · [Specification](spec.md)

## Summary

Replace the protected index placeholder with «Сьогодні». Load one session-scoped snapshot for counts, alerts, forecasts, usage, and Owner purchasing. The backend supplies the operational values. The browser formats them and links to the existing shift and purchase destinations.

## Technical Context

Use the existing React/JSX/Vite application, React Router, AuthProvider, centralized API client, CSS Modules, design tokens, and MSW. Use Vitest, React Testing Library, and Playwright. Scope is one read-only route across desktop and mobile. The page keeps a single in-memory snapshot per load and requires no new dependencies or persistence.

## Constitution Check

- **Mock-first implementation.** On 2026-12-11, the maintainer approved the five-task plan and task list and authorized the [provisional OpenAPI contract](../../docs/api/today.openapi.yaml) for MSW-backed frontend development. Backend agreement is pending and is required before real backend integration. See the [contract handoff](contracts/README.md).
- **After design.** The existing route guards, protected client, development-only mocking, Ukrainian design system, and backend ownership of inventory calculations satisfy the architecture and security gates. Existing tests and approved baselines remain regression gates. Playwright screenshots provide temporary design evidence on both layouts.

## Project Structure

- `src/pages/` and `src/routing/AppRouter.jsx` for Today and its protected route. Reuse the application shell, navigation, and CSS tokens.
- `src/api/` and `src/api/mocks/` for the endpoint wrapper and MSW handlers. Use `useAuth().protectedRequest` to inherit cookie credentials, session cancellation, and 401 handling.
- `tests/component/`, `tests/unit/`, and `tests/e2e/` for focused coverage. Keep existing shell snapshot files and pixel checks.
- [Research](research.md), [data model](data-model.md), [contract handoff](contracts/README.md), and [validation guide](quickstart.md) support task creation.

## Implementation Slices

| Slice                    | Deliverable and verification                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Snapshot integration  | Bind the Today endpoint to the protected client using the provisional contract. Add role-aware MSW fixtures for populated, empty, unauthorized, forbidden, and failed reads. Test the endpoint and response mapping with representative payloads.                                                                                                                                                                                                                                    |
| 2. Inventory dashboard   | Wire the protected index route, keep the heading visible through all states, and build the responsive summary, alert sections, and bell shortcut. Cover mapping, loading, empty, and retry with focused component tests. Move the existing shell screenshot capture to a test-only fixture with real authenticated shell, navigation, sign-out, and the historical index placeholder. Retain the existing screenshot bytes and pixel assertions, and run their checks in this slice. |
| 3. Usage and actions     | Add CSS bars with a labeled seven-day average and accessible daily values. Display available Owner purchasing data, wire purchase and shift links, and test role restrictions and destinations. Run the build and relevant routing tests.                                                                                                                                                                                                                                            |
| 4. Authenticated journey | Exercise the live Today route through existing MSW sign-in in Playwright. Check the main populated view and navigation, and use temporary desktop/mobile screenshots to compare with the Figma exports.                                                                                                                                                                                                                                                                              |
| 5. Final regression      | Run and record a successful `npm run verify`, including the existing visual suite.                                                                                                                                                                                                                                                                                                                                                                                                   |

Use Ralph’s `staged` profile at task creation with lint and format as routine checks, targeted checks per slice, and the full chain at the final task. Keep screenshot captures out of baseline directories and omit new manifests and checkpoint entries.
