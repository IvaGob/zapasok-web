# Tasks for Stock Receiving

## Phase 1 · Setup and protected API

Use the [spec](spec.md), [plan](plan.md), [research](research.md) and [contracts](contracts/README.md). Keep existing dependencies and architecture.

**Maintainer decision · 2026-12-12** — The maintainer approved the specification, plan, five tasks and [provisional API contract](../../docs/api/receipt.openapi.yaml) for mock-first MVP development with MSW. Backend agreement remains pending and is mandatory before live integration.

- [x] T001 Add reusable protected write support in `src/api/client.js` and bind POST /api/receipts in `src/api/receiptEndpoints.js`.
  - Prerequisites — Maintainer approval for mock-first implementation as described above.
  - Use AuthProvider’s protectedRequest in both modes. Opt in only the intended method and relative endpoint. Acquire same-session proof internally, include credentials, reject redirects and respect cancellation and session changes. Preserve auth and 401 behavior. Discard rejected proof for a future explicit action. Never retry the mutation.
  - Start with contract tests in `tests/unit/receiptEndpoints.test.js` for headers, proof failure before dispatch, matching 201, malformed confirmation, 401/403 and 422. Decode receipt field codes without relaxing auth filtering. Validate [data-model.md](data-model.md) fields `Confirmation.productId`, `Confirmation.batchId`, `Confirmation.movementId`, `Confirmation.newStock`, `Confirmation.daysRemaining` and `Confirmation.status` against the linked response.

## Phase 2 · Shared foundation

- [x] T002 Implement session-aware receipts in `src/api/mocks/receiptHandlers.js` and share inventory with `src/api/mocks/stockHandlers.js` and `src/api/mocks/todayHandlers.js`.
  - Prerequisites — T001.
  - Register through `src/api/mocks/browser.js` and `src/api/mocks/sessionFixture.js` behind the existing development gate. Clone seeds per partition and test. Validate session, role, proof, product and draft before changing anything.
  - In `tests/unit/receiptHandlers.test.js` prove the [mock inventory](data-model.md#mock-inventory) through reads. Check SC-004, one ordered batch and movement, matching detail, filters, counts, low-stock alerts and Owner notice with Employee redaction. Preserve unrelated rows despite ID collisions. Verify isolation and unchanged reads after rejection. Use fixture outcomes only. Production calculations belong to the backend.

## Phase 3 · US1 Record a delivery (P1)

- [x] T003 [US1] Replace only the protected /receive placeholder in `src/routing/AppRouter.jsx` with `src/pages/ReceivePage.jsx` and `src/pages/ReceivePage.module.css`.
  - Prerequisites — T002.
  - Reuse the shell, unfiltered Stock list, fixed unit labels and tokens. Follow m05 with Ukrainian labels, back navigation, linked errors and keyboard/touch support. Adapt to desktop without overflow. Implement [data-model.md](data-model.md) rules for `Product.id`, `Product.name`, `Product.unit`, `Product.defaultShelfLifeDays`, `Draft.productId`, `Draft.quantity`, `Draft.receivedDate`, `Draft.expiryDate` and the automatic/manual suggestion.
  - Independently test in `tests/component/ReceivePage.test.jsx` both roles, signed-out redirect, loading, empty and retry states, minimum quantity, earlier/equal expiry, missing default and manual edits or clearing across date changes. Invalid drafts send nothing. Preserve Owner-only restrictions and existing routing probes. T004 completes the successful save.

## Phase 4 · US2 Correct errors safely (P1)

- [ ] T004 [US2] Connect `src/pages/ReceivePage.jsx` to T001 and implement the [save lifecycle](data-model.md#save-lifecycle) for US1 and US2.
  - Prerequisites — T003.
  - Lock before proof acquisition through settlement, show progress and prevent edits and duplicate clicks or Enter. Confirm only a matching result with submitted product, unit and balance. Ignore stale results. Keep confirmation on read failure and retry only the read.
  - In `tests/component/ReceiveSave.test.jsx` prove one POST and confirmation, zero POST on proof failure, retained draft and explicit correction after rejection, unavailable product reload and denied access. For lost, invalid or server-failed confirmation, direct users to «Склад» before resubmitting. Assert no automatic replay.

## Phase 5 · US3 Verify inventory (P2)

- [ ] T005 [US3] Add the authenticated @dev-only journey in `tests/e2e/receiving.spec.js` and complete final regression.
  - Prerequisites — T004.
  - Parameterize Employee and Owner on mobile and desktop with isolated sign-ins. Receive flour #14 to sufficient stock. Repeat activation while pending and verify one POST, confirmed balance, one new batch and movement, and correct Stock and Today lists and counts on first revisit. Check signed-out access separately.
  - Inspect temporary screenshots against m05 and the desktop design system per [quickstart](quickstart.md). Preserve all tests and approved baselines. No new manifests, baselines or checkpoints.

## Final phase · Verification and delivery

T005 requires Ralph’s global `npm run verify` to pass. Agents run focused checks only, including the new browser test. Ralph owns independent verification via [ralph.json](ralph.json), routine lint/format and targeted checks for T001–T004, broader integration and build at T004, then the full chain at T005. Do not duplicate the full suite.

## Dependencies and MVP strategy

T001 → T002 → T003 → T004 → T005. Deliver the working US1 and US2 save together by T004, then prove US3 before MVP completion. Keep implementation serial. Independent checks can run in parallel within each story, pairing form with routing tests (US1), save with auth tests (US2), and isolated role journeys (US3).
