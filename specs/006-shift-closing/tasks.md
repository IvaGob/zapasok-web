# Tasks for Shift Closing

**Maintainer decision · 2026-12-12** — The maintainer approved the [specification](spec.md), [plan](plan.md), five tasks below and [provisional API contract](../../docs/api/shift.openapi.yaml) for mock-first MVP implementation with MSW. Backend agreement remains pending and is mandatory before live integration.

Follow the [research](research.md) and [contract references](contracts/README.md).

## Phase 1 · Protected API setup

- [x] T001 Extend the exact protected POST allowlist in `src/api/client.js` with /api/shift-close and bind it in `src/api/shiftEndpoints.js`.
  - Prerequisites — Maintainer approval for mock-first implementation as described above.
  - Start with `tests/unit/shiftEndpoints.test.js`. Reuse Feature 005's protectedRequest in both modes. Verify same-session CSRF, credentials, no dispatch on proof failure, 401/403 handling, indexed 422 problems and unchanged receipts. Never retry a mutation or widen protection to unrelated paths.
  - Encode the request and validate the response using [data-model.md](data-model.md) `Submission.items`, `Confirmation.closedAt`, `Confirmation.performedBy`, `Confirmation.processedItemsCount` and `Confirmation.spoiledItemsCount` against the contract. Treat malformed or inconsistent success as uncertain.

## Phase 2 · Shared inventory foundation

- [x] T002 Add `src/api/mocks/shiftHandlers.js` to the existing inventory partition in `src/api/mocks/sessionFixture.js` and register through `src/api/mocks/browser.js`.
  - Prerequisites — T001.
  - Test first in `tests/unit/shiftHandlers.test.js`. Validate session, role, proof and all entries before committing together. Reject a later invalid row without changing any reads. Isolate tests and preserve prior receipts.
  - Follow [shared fixture rules](data-model.md#shared-fixture-rules) for FEFO, usage before spoilage, per-batch movements, list/detail balances and Today alerts and counts. Protect unrelated records and Employee redaction. Limit simulation to fixtures. Production validation, allocation and forecasting stay on the backend.

## Phase 3 · US1 Record a shift (P1)

- [x] T003 [US1] Replace the protected /shift placeholder in `src/routing/AppRouter.jsx` with `src/pages/ShiftClosePage.jsx` and `src/pages/ShiftClosePage.module.css`.
  - Prerequisites — T002.
  - Use the existing shell, tokens, m06, date, operator and unfiltered Stock list. Provide accessible Ukrainian paired inputs for keyboard and touch. Apply [data-model.md](data-model.md) `Row.productId`, `Row.name`, `Row.currentStock`, `Row.unit`, `Row.usedQuantity`, `Row.spoiledQuantity` and `Submission.items` to the draft and summary.
  - In `tests/component/ShiftClosePage.test.jsx` cover both roles, loading, empty and retry states. Verify comma decimals, blank versus explicit zero, clearing, invalid input and filled/spoiled counts. Empty or invalid drafts cannot submit. T004 completes the save.

## Phase 4 · US2 Correct errors safely (P1)

- [x] T004 [US2] Connect Зберегти зміну in `src/pages/ShiftClosePage.jsx` to T001 and implement the [save outcomes](data-model.md) for US1 and US2.
  - Prerequisites — T003.
  - Lock before proof acquisition through settlement. Freeze ordered [data-model.md](data-model.md) `Submission.items` and map indexed errors to submitted product IDs across omitted rows. Explain combined excess, show unindexed errors at form level and preserve correctable entries. Ignore stale session results.
  - In `tests/component/ShiftSave.test.jsx` prove rapid activation yields one POST, proof failure yields none, rejection allows explicit correction and only confirmed success retires the draft. A failed refresh retries only the read. After lost or ambiguous responses warn, link to Stock/history and block immediate replay.

## Phase 5 · US3 Verify inventory (P2)

- [ ] T005 [US3] Add the authenticated @dev-only journey in `tests/e2e/shift.spec.js` and complete final regression.
  - Prerequisites — T004.
  - Exercise Employee and Owner on desktop and mobile with isolated sessions. Check signed-out redirect and Owner-only restrictions. Verify one mixed save, returned counts and fresh Stock, batches, USED/SPOILED history and Today alerts on first revisit. Cover the [5 л to 3 л example](quickstart.md) with isolated fixture data.
  - Inspect temporary screenshots against m06 and the desktop shell for readability and overflow. Preserve tests and approved baselines. Add no manifests, baselines or checkpoints.

## Final verification and dependencies

T001 → T002 → T003 → T004 → T005. Deliver the working US1 and US2 flow together at T004. Require US3 and regression for MVP completion. Keep tasks serial. Parallel checks can pair form and routing tests for US1, save and session tests for US2, and isolated role journeys for US3.

Agents run focused tests only, including the new browser test at T005. [Ralph](ralph.json) independently runs lint, formatting and targeted checks for T001–T004, adds build at T004 and owns the sole full `npm run verify` at T005. No new dependencies or controller changes.
