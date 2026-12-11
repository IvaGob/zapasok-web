# Feature Specification: Today Dashboard

**Feature** `003-today-dashboard`  
**Created** 2026-12-11  
**Status** Mock-first frontend implementation authorized  
**Input** Deliver the «Сьогодні» dashboard for the frontend MVP using the existing designs, application shell, and role rules.

## User Scenarios & Testing

### User Story 1 - Review inventory priorities (P1)

As an Employee or Owner, I want to see what is expiring, what to use first, and what is running low when I sign in, so I can prioritize work.

**Independent test.** Sign in with a populated inventory snapshot and review the dashboard on desktop and mobile.

1. **Given** a valid session and a populated snapshot, **when** the user opens «Сьогодні», **then** the date, summary counts, alert count, and three alert groups reflect the snapshot.
2. **Given** a running-low alert and available usage history, **when** the user reviews the dashboard, **then** they can read the supplied stock coverage forecast and the featured product’s 14-day usage with its seven-day daily average.
3. **Given** a populated alert group, **when** the user activates the bell, **then** they reach the on-page alert groups.

### User Story 2 - Open the next workflow (P1)

As a staff member, I want to open shift closing from Today. As an Owner, I also want to open the prepared purchase list when one is available.

**Independent test.** Open Today as each role and exercise the available actions.

1. **Given** either authenticated role, **when** the user selects «Закрити зміну» on desktop or «Зміна» in mobile navigation, **then** the shift route opens.
2. **Given** an Owner and a prepared purchase list, **when** the Owner selects «Відкрити список», **then** the purchase route opens.
3. **Given** an Employee, **when** they view Today, **then** purchase-only content and navigation are hidden. Direct access to the purchase route returns them to Today.

### User Story 3 - Understand missing or unavailable data (P1)

As a staff member, I want to distinguish a clear inventory from a failed load and recover from a temporary failure.

**Independent test.** Open Today with a delayed response, an empty snapshot, and a failure followed by a successful retry.

1. **Given** a pending load, **when** Today opens, **then** a loading indicator is visible until the request resolves.
2. **Given** a successful snapshot with no alerts, **when** it loads, **then** Today shows zero alert counts and a clear Ukrainian empty message. Any available stock information remains visible.
3. **Given** a failed load, **when** the user selects retry and the service responds successfully, **then** Today replaces the error with the returned snapshot without a page reload.

### Edge Cases

- A missing session, including one that expires while Today loads, sends the user to `/login` through the existing session flow. An access-denied response with a valid session shows a Ukrainian access error.
- A snapshot can contain alerts in only some groups. Empty groups show zero, and populated groups retain their rows.
- Unavailable forecasts or usage history are shown as unavailable where applicable. A missing prepared purchase list hides its summary and action.

## Requirements

### Functional Requirements

- **FR-001.** Today at `/` serves both authenticated roles and reuses the existing role-aware desktop sidebar and mobile bottom navigation.
- **FR-002.** Show the Ukrainian dashboard heading and business date, with the last update time on desktop when supplied. Show counts for all three alert groups and the total number of stocked products, with the stock count in the desktop summary.
- **FR-003.** Show the groups «Спливає сьогодні», «Використати першим», and «Закінчується» in that order. Display names and supplied status, timing, and quantities with units. Include expiring-today and overdue batch information, quantities at risk before expiry, and remaining stock coverage as applicable. Show recommended buy quantities on the Owner view when supplied. The bell and group summaries reflect the same snapshot.
- **FR-004.** Show the featured product’s usage for the last 14 days and its supplied seven-day daily average when history is available. Show Owners a prepared-list summary with supplier and item counts and an urgency note when provided. «Відкрити список» opens `/purchase`. The shift action opens `/shift`. Stock and receiving remain accessible through the existing navigation.
- **FR-005.** Follow the desktop reference’s summary cards and side-by-side alert groups, and the mobile reference’s compact counts and stacked groups. Use the existing design system and Ukrainian interface text. Keep actions keyboard-operable and convey status with text as well as color.
- **FR-006.** Distinguish loading, successful empty data, access denial, and recoverable errors. Offer retry for recoverable failures and use the returned snapshot after recovery.

### Key Entities

- **Today snapshot.** Business date, update time, stocked-product count, alert counts and groups, optional featured usage, and an optional Owner-only purchase summary.
- **Inventory alert.** Product and, where applicable, batch identity, alert category, status, relevant dates, quantities and units, and supplied stock coverage or purchase recommendation.
- **Featured usage.** Product, unit, dated daily amounts over the reference window, and seven-day daily average.
- **Prepared purchase summary.** Supplier and item counts and optional urgency note for the available list.

## Success Criteria

### Measurable Outcomes

- **SC-001.** At the desktop and mobile reference sizes, both roles can read all three alert counts and groups without page-level horizontal scrolling. Displayed counts and row details match a known populated snapshot.
- **SC-002.** From Today, the shift destination and an available Owner purchase list each open in one action. The purchase action is absent for Employees, and a direct purchase visit returns them to Today.
- **SC-003.** A delayed load, a successful empty result, and a temporary failure each produce a distinct visible state. One retry restores populated content when data becomes available.

## Assumptions

- The mobile export ends after the alert groups. Keep that order and place the available usage and Owner purchase sections below the alerts in the scrollable page. Use the bell as a shortcut to the existing alert groups. The feature adds no alert inbox, read tracking, or dashboard-specific product-detail links.
- The Figma examples show an Owner view with purchase navigation. Apply the route diagram’s Owner restriction on both layouts. Show forecast information for both roles and purchasing recommendations to Owners. Existing route placeholders are valid destinations for this feature. Stock, receiving, shift closing, and purchase workflows are separate scope.
- Production depends on the backend supplying a session-scoped snapshot with the business date and freshness, inventory counts and alert details, computed forecasts and usage summary, and permitted purchase information. The backend decides alert classification, forecast values, the featured product, and purchase readiness. Figma names, values, and thresholds serve as sample data.
- Use the maintainer-approved provisional OpenAPI contract for `GET /api/today` for mock-first frontend development. Backend team agreement is required before integration with the real service. Cover authenticated Employee and Owner access, Owner-only response data, successful populated and empty responses, and applicable session, access and service failures. Reuse the centralized client and session conventions. Supply contract-aligned MSW responses for development and tests with the existing mock flag.
- Plan approximately 4–7 cohesive tasks using Ralph’s existing staged verification profile. Run focused checks for data-to-display mapping, role gating, and retry, and cover the main signed-in journey in a browser. Verify both reference layouts with temporary screenshots and run the full regression chain at feature completion. Preserve existing tests and approved baselines. Feature 003 requires no new screenshot manifest, baseline adoption, or intermediate human checkpoint.

### References

- [Use-case diagram](../../docs/requirements/use_case_zapasok.drawio) and [route diagram](../../docs/architecture/frontend_routes_zapasok.drawio)
- [React component diagram](../../docs/architecture/frontend_react_components_zapasok.drawio)
- [Design index](../../docs/design/index.md), [desktop Today](<../../docs/design/screens/d01_sohodni 1.png>), and [mobile Today](<../../docs/design/screens/m02_sohodni 1.png>)
