# Implementation Plan: Purchase Management

**Branch** `007-purchase-management` · **Date** 2026-12-12 · [Specification](spec.md)

## Summary

Replace the Owner purchase placeholder with a read-only Ukrainian list. Owners can copy prepared supplier messages, download a freshly generated CSV and print the displayed list. Keep Today navigation, forecasts, inventory writes and authentication behavior unchanged.

## Technical Context

- **Platform** — JavaScript/JSX, React 19, Vite 8, React Router, AuthProvider, Fetch, CSS Modules and existing tokens. Desktop and mobile browsers. No new dependencies.
- **Scope and storage** — one route, one plan read per entry or retry, one export read per explicit action. Page-local state and existing partitioned MSW inventory only.
- **Verification** — Vitest, React Testing Library, Playwright and Ralph’s existing staged profile.

## Constitution Check

The specification and diagrams place Purchase inside the Owner shell. The [maintainer decision](tasks.md) records prior approval of the plan and provisional contract for MSW development under Principle III.

After design, both reads use the protected client, existing role boundaries and isolated mocks. Responsive, accessibility and regression checks are included. Live integration remains conditional on backend agreement and Employee data exclusion as detailed in [research](research.md).

## Project Structure

### Documentation (this feature)

[Decisions](research.md) · [Data model](data-model.md) · [Contracts](contracts/README.md) · [Validation](quickstart.md)

### Source Code (repository root)

Keep the existing frontend structure. Add purchase endpoints under `src/api/`, handlers under `src/api/mocks/`, and `PurchasePage.jsx` with its CSS Module under `src/pages/`. Wire only the existing route in `src/routing/AppRouter.jsx`. Place tests alongside their current unit, component and browser peers.

## Five implementation tasks

1. **Protected reads and decoding (FR-001–003, 006–007).** Follow Today’s endpoint factory with `useAuth().protectedRequest` for both GETs in mock and live modes. Use abort signals, no-store, redirect rejection and existing success/problem decoders. Validate plan shape and order. For CSV require 200, no-store, attachment, `text/csv`, valid UTF-8 and the contract header, allowing a header-only file. Test mapping, malformed responses, 401 and 403.
2. **Shared inventory mocks (FR-001, 008).** Register both routes in browser and session fixtures. Check session and Owner before reading the partition. Build one current plan per request using shared products, supplier lookup, fixture contacts and a few stock-dependent sample outcomes. Generate messages and escaped CSV from those same rows. Test confirmed receipt and shift changes, rejection, unaffected products, fresh partitions and Employee response bodies including Today. Keep production formulas out of mocks.
3. **Owner list and recovery (FR-001–004, 007).** Replace only the purchase placeholder under RequireOwner. Keep Today’s link and existing shell. Follow d03/m07 for generation time, desktop totals and explanation, ordered cards, contact, delivery days, Ukrainian quantities and textual urgency. Test loading, empty, invalid data, retry and route redirects. Retain central 401 handling, clear content on 403 and cancel reads on unmount or identity change.
4. **Copy, CSV and print (FR-004–007).** Copy each card’s exact message through the Clipboard API. Use a labeled desktop selector and read-only preview preserving line breaks. Mobile copy-all separates supplier-labeled messages with blank lines in plan order. Report success only after copying. Disable pending actions, recheck current Owner session before downloading validated bytes, use a safe CSV filename and revoke the object URL. Suppress stale results including late clipboard feedback. Keep ordinary failures retryable. Use browser print and print CSS to retain all cards and hide navigation and controls. Test selection, exact text, failures, stale exports and denied access.
5. **Integrated Owner journey and regression (FR-001–008).** Exercise sign-in, Today → Purchase, copy, download and access denial in Playwright. Check desktop print layout and both responsive views using temporary screenshots. Run the full completion checks in the [quickstart](quickstart.md).

Use staged lint and format checks plus focused tests per task. Add build and broader affected tests at page and action integration. Task 5 requires `npm run verify`. No controller changes, intermediate checkpoints, baseline updates or new manifests.

## Complexity Tracking

Maintainer approval of the provisional contract is limited to mock-first work. No alternative client, inventory store, order workflow or new library is needed.
