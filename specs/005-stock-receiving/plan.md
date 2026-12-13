# Implementation Plan: Stock Receiving

**Branch** `005-stock-receiving` · **Date** 2026-12-12 · **Input** [Specification](spec.md)

## Summary

Replace the protected `/receive` placeholder with one Ukrainian form for Employees and Owners. Record one batch, show confirmed results and read current inventory on return to Stock and Today. Keep shift, purchasing and catalog administration outside this change.

## Technical Context

React 19, JavaScript/JSX, Vite and React Router 8 target mobile and desktop browsers. Reuse AuthProvider, protectedRequest, Fetch, MSW, CSS Modules and tokens.css. Keep draft state local and mock inventory in memory. One list read supplies product options. Each save sends at most one mutation. No dependencies, persistent client store or forecasting logic.

## Constitution Check

- **Before research** — I–II, IV–VIII support the scoped design, existing guards, mobile reference, accessible controls and staged tests. Implementation remains a later task phase. Principle III requires contract approval. The user explicitly allows provisional mock work for 005.
- **After design** — The [write contract](../../docs/api/receipt.openapi.yaml) covers roles, proof, payloads and errors. Mock planning passes under that instruction. Backend agreement remains outstanding and blocks live integration. No approved contracts, visual baselines or controller settings change.

## Project Structure

### Documentation (this feature)

[Research](research.md) · [Data model](data-model.md) · [Contract index](contracts/README.md) · [Validation guide](quickstart.md)

### Source Code (repository root)

Five implementation tasks, each including its own tests.

1. **Protected receipt submission (FR-001, 005).** Add `src/api/receiptEndpoints.js` over AuthProvider’s protectedRequest. In `src/api/client.js` bind same-session proof acquisition to the exact relative POST, propagate cancellation, include credentials, reject redirects and never replay. Validate 201 JSON, matching product and metrics. Provide a receipt problem mapper before auth field filtering. Test proof failure, headers, 401, 403, 422 and malformed success with Vitest.
2. **Shared mock receipt (FR-006).** Register the POST in `src/api/mocks/browser.js` and `sessionFixture.js`. Share a fresh fixture with existing Stock and Today handlers per partition/test. Validate session, role, proof, product and fields before any change. Test accepted and rejected writes through subsequent reads, including isolation and role visibility.
3. **Form and access (FR-001–004, 007).** Wire `src/pages/ReceivePage.jsx` and its CSS Module under RequireAuth/AppLayout in AppRouter, excluding the placeholder. Use createStockEndpoints.listProducts(), existing unit labels, back navigation, semantic controls and linked errors. Follow m05 field order on mobile and the desktop shell and design system at larger widths. Test access, loading, empty list, read retry and date/quantity boundaries with React Testing Library. Preserve existing routing and 401 probe coverage when the page starts fetching.
4. **Save and recovery (FR-005–006).** Connect submit to task 1. Guard synchronously before proof acquisition, disable pending edits and repeated submits, and follow the [state transitions](data-model.md). Test repeated clicks/Enter, confirmed balance, correction, unavailable product, denial and uncertain outcomes through the form. Run broader auth, Stock, Today and build checks.
5. **Authenticated journey and regression (SC-001–004).** Add a parameterized Playwright journey in `tests/e2e/receiving.spec.js` using existing sign-in fixtures and @dev-only. Verify both roles and widths, Stock detail and Today on first revisit. Inspect temporary screenshots and run full regression per [quickstart](quickstart.md).

Use Ralph’s existing [staged profile](../../README-SDD.md) with routine lint/format, targeted task checks, broader integration checks and final `npm run verify`. Keep all regression coverage. No intermediate checkpoints, new manifests, baseline changes or controller edits.
