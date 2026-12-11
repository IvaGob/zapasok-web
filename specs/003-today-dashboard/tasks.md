---
description: 'Implementation tasks for the Today dashboard MVP'
---

# Tasks for Today Dashboard

**Inputs** [Specification](spec.md), [plan](plan.md), [data model](data-model.md), [research](research.md), [OpenAPI contract](../../docs/api/today.openapi.yaml), and [validation guide](quickstart.md).

**Maintainer approval · 2026-12-11** The five-task list and provisional Today OpenAPI contract are approved for mock-first frontend implementation. Backend team agreement remains pending and is required before real backend integration. See the [contract handoff](contracts/README.md).

## Foundation

- [x] T001 Integrate the Today API in `src/api/todayEndpoints.js` and register contract-aligned handlers from `src/api/mocks/todayHandlers.js` through the existing development MSW bootstrap in `src/main.jsx`.
  - Prerequisites — Maintainer approval of the task list and provisional frontend contract, recorded above.
  - Acceptance — One credentialed `GET /api/today` through the existing protected request path with normal 401 invalidation and cancellation. MSW uses the active mock session and supports populated, empty, 401, 403, and recoverable service-error responses. Employee payloads omit purchase fields. Verify representative mapping and session behavior in `tests/unit/todayEndpoints.test.js`.
  - Contract coverage — Implement the snapshot and fixture payloads using the [data model and its wire definitions](data-model.md), including `TodayRs.businessDate`, `TodayRs.businessTimeZone`, `TodayRs.updatedAt`, `TodayRs.alertsCount`, `TodayRs.expiringToday`, `TodayRs.useFirst`, `TodayRs.lowStock`, `TodayRs.purchaseBanner`, and `TodayRs.consumptionChart`. Keep calculations and alert ordering on the backend.

## US1 and US3 · Inventory priorities and recovery

- [x] T002 [US1] Build responsive summary cards, alert groups, and the bell shortcut in `src/pages/TodayPage.jsx` and `src/pages/TodayPage.module.css`, and wire the protected index in `src/routing/AppRouter.jsx`.
  - Prerequisites — T001.
  - Acceptance — The Ukrainian heading stays visible through loading, empty, access-denied, error, and retry states. Desktop groups sit side by side and mobile groups stack. The bell reaches the alert groups by keyboard. Show server-provided counts, dates, quantities, and forecast details. In `tests/component/TodayPage.test.jsx`, verify rendered mapping, zero-alert data, and a successful retry after a failed load, with a distinct pending state.
  - Mapping — Use the [data model and its wire definitions](data-model.md) for `TodaySummary.expiringTodayCount`, `TodaySummary.useFirstCount`, `TodaySummary.lowStockCount`, `TodaySummary.totalProductsCount`, `ExpiringBatchAlert.receivedDate`, `ExpiringBatchAlert.expiryDate`, `ExpiringBatchAlert.daysOverdue`, `ExpiringBatchAlert.remainingQuantity`, `UseFirstAlert.expiryDate`, `UseFirstAlert.atRiskQuantity`, `UseFirstAlert.batchRemainingQuantity`, `LowStockAlert.status`, and `LowStockAlert.daysRemaining`.
  - Shell regression — Adapt `tests/visual/shellCapture.js` to a test-only entry in `tests/fixtures/shell.html` and `tests/fixtures/shell.jsx`. Render the real AuthProvider, route guard, AppLayout, role-aware navigation and sign-out with the historical placeholder. Keep the approved PNGs and exact pixel assertions in `tests/visual/shell.spec.js`.

## US2 · Usage and next actions

- [ ] T003 [US2] Add usage and workflow actions to `src/pages/TodayPage.jsx` and `src/pages/TodayPage.module.css`, with focused coverage in `tests/component/TodayActions.test.jsx`.
  - Prerequisites — T002.
  - Acceptance — Render the supplied 14 days with CSS bars, accessible date and quantity values, and the supplied seven-day average. Owners see the available purchase summary, urgency details, and recommended quantities. Employees see no purchasing data or actions, and direct `/purchase` access returns them to Today. The desktop shift action opens `/shift`, and the existing mobile shift navigation remains available. The Owner list action opens `/purchase`.
  - Mapping — Follow [data-model.md](data-model.md) for `ConsumptionChart.points`, `ConsumptionChart.average7Days`, `ConsumptionPoint.date`, `ConsumptionPoint.usedQuantity`, `PurchaseBanner.suppliersCount`, `PurchaseBanner.itemsCount`, `PurchaseBanner.urgentNotice`, `UrgentPurchaseNotice.supplierDeliveryDays`, `UrgentPurchaseNotice.daysRemaining`, and `LowStockAlert.recommendedOrderQuantity`.

## Integration and final verification

- [ ] T004 [US1] Cover the main signed-in journey on the real index route in `tests/e2e/today-dashboard.spec.js`.
  - Prerequisites — T003.
  - Acceptance — Sign in through the existing MSW flow and verify the populated dashboard and a workflow link. Cover desktop and mobile at the Today reference sizes. Capture screenshots from the same Playwright run into temporary test output, compare them with the two Figma exports, and record observations. Use `@dev-only` for mock-dependent scenarios. Keep captures out of approved baseline paths and use ordinary Playwright test output.

- [ ] T005 Verify the integrated feature with the existing `npm run verify` chain in `package.json`.
  - Prerequisites — T004.
  - Acceptance — Ralph records a passing full regression chain and the approved PNGs under `tests/visual/baselines/` retain their existing bytes. Review the earlier task evidence for functional and responsive acceptance. The final task inherits the global gate without additional targeted commands.

## Execution order

T001 → T002 → T003 → T004 → T005. These slices share the route and snapshot, so Ralph can run them sequentially. T002 delivers the first independently testable dashboard and recovery flow. T003 completes the MVP behavior. T004 and T005 establish browser and regression evidence.
