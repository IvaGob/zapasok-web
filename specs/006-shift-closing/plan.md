# Implementation Plan: Shift Closing

**Branch** `006-shift-closing` · **Date** 2026-12-12 · [Specification](spec.md)

## Summary

Replace the protected shift placeholder with a Ukrainian inventory form. Submit one reviewed draft, show confirmed results and verify subsequent Stock and Today reads. Start with the [provisional contract](../../docs/api/shift.openapi.yaml) and shared mocks.

## Technical Context

React 19, JavaScript/JSX, Vite, React Router, AuthProvider, Fetch, CSS Modules and existing tokens. One responsive page, one unfiltered Stock list read per load and at most one in-flight save. Keep drafts in memory and authoritative data on the backend. Use MSW in development and tests, Vitest with Testing Library for focused checks and Playwright for the journey. No new dependencies.

## Constitution Check

- **Before design** — Principles I–II and IV–VIII fit the existing protected shell, design system, isolated mocks and staged checks. Principle III requires approved contracts. The user's explicit 006 exception permits provisional mock-first work. Backend agreement is still required before live integration.
- **After design** — The single operation, existing reads and five scoped steps preserve those boundaries. No backend approval claimed, new manual checkpoints, production mock authentication or changes to Ralph. Implementation follows subsequent task generation.

## Project Structure

### Documentation (this feature)

[Research](research.md) records discrepancies. [Data model](data-model.md) defines draft and outcome rules. [Contracts](contracts/README.md) links the canonical schemas. [Quickstart](quickstart.md) covers verification.

### Source Code (repository root)

Keep endpoint logic in `src/api/`, shared fixtures in `src/api/mocks/`, route binding in `src/routing/AppRouter.jsx` and the page and CSS module in `src/pages/`. Use the existing unit, component and end-to-end test directories.

## Five implementation tasks

1. **Protected close operation (FR-004–005).** Extend the client's exact protected POST allowlist from receipts to include /api/shift-close. Add shiftEndpoints.js using the same client in both modes, credentials, protectedWrite and current CSRF lifecycle. Decode confirmation and problem responses. Test proof failure, no automatic retry, valid and ambiguous responses, and receipt regression.
2. **Shared mock transaction (FR-006–007).** Register a shift handler against sessionFixture's existing inventory. Check session, role, proof and every item before publishing changes together. Apply the [fixture rules](data-model.md) only to affected records. Test mixed deductions, earlier receipts, atomic rejection of a later row and fresh state per test.
3. **Accessible draft (FR-001–003).** Bind ShiftClosePage under RequireAuth and AppLayout and exclude /shift from placeholders. Use AuthProvider and Stock listProducts. Follow [m06 and the design system](../../docs/design/index.md) with date, operator, balances, paired product-labelled decimal controls and counts. Adapt to desktop using existing shell styles. Test roles, read states, comma input, explicit zero, invalid drafts and summary counts.
4. **Save and recovery (FR-004–007).** Wire Зберегти зміну to a synchronous single-flight guard and frozen submission order. Implement the [outcomes](data-model.md), accessible feedback and fresh reads on revisit. Test rapid activation, sparse indexed rejection and correction, lost responses, confirmed results and failed refresh. Include routing, receiving and build checks.
5. **Journey and regression (SC-001–004).** Add the authenticated Playwright journey through Shift, Stock, batches, movements and Today. Check both roles and layouts, signed-out redirect and temporary screenshots. Run full `npm run verify` and preserve existing tests and approved baselines.

Use Ralph's existing staged profile with lint and format checks throughout, targeted functional checks per task, broader checks at integration and task 5 as final. No controller edits, visual manifests or baseline adoption.
