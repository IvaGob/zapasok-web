# Feature Specification: Purchase Management

**Feature Branch**: `007-purchase-management`  
**Created**: 2026-12-12  
**Status**: [Maintainer approved for mock-first development](tasks.md)  
**Input**: Owners need a current supplier-by-supplier list to prepare purchases in «Закупівля».

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Review recommendations securely (Priority: P1)

An Owner follows the «Сьогодні» purchase summary or opens «Закупівля» directly to see what to buy and which items are urgent.

**Why this priority**: The list supports replenishment decisions and contains restricted information.

**Independent Test**: Open a plan with two suppliers, mixed urgency and fractional quantities as an Owner. Repeat direct access as an Employee and signed-out visitor.

**Acceptance Scenarios**:

1. **Given** an Owner with a summary, **when** they follow its link, **then** the current plan opens with its generation time, supplier groups, contact details, delivery times and recommended items.
2. **Given** a confirmed receipt or shift closing that changes a recommendation, **when** the Owner reopens the list, **then** the affected quantity, membership, urgency and supplier message reflect the new plan.
3. **Given** an Employee or signed-out visitor, **when** they open `/purchase`, **then** they return to `/` or `/login` respectively without requesting or seeing purchasing data.

### User Story 2 - Prepare supplier communications and export (Priority: P1)

An Owner copies a supplier’s prepared message or downloads the current list for use outside zapasOk.

**Why this priority**: Owners can act on recommendations without retyping quantities.

**Independent Test**: Use two distinct supplier messages and inspect copied text, a downloaded file and desktop print preview.

**Acceptance Scenarios**:

1. **Given** two suppliers, **when** the Owner copies from a card or changes the desktop selection and copies the preview, **then** only that supplier’s supplied text is copied, preserving line breaks.
2. **Given** a populated mobile list, **when** the Owner selects «Скопіювати все», **then** each message appears once in list order with clear supplier separation.
3. **Given** an unchanged plan, **when** the Owner chooses CSV on either layout or «Друк» on desktop, **then** the file or print preview includes every supplier and item with quantities, units and urgency.

### User Story 3 - Understand and recover from interruptions (Priority: P2)

An Owner can tell whether purchases are unnecessary or information is unavailable.

**Why this priority**: A failed read must never suggest that stock is sufficient.

**Independent Test**: Exercise a slow load, an empty plan, failed reads followed by recovery, denied clipboard access and a failed download.

**Acceptance Scenarios**:

1. **Given** a pending load, **when** a valid empty plan arrives, **then** loading gives way to a Ukrainian no-purchases-needed message without active list actions.
2. **Given** an unavailable or invalid plan, **when** the Owner retries after recovery, **then** the current list appears without reloading the application.
3. **Given** a copy or export failure with access still valid, **when** the action fails, **then** the list remains usable and the Owner sees an actionable error and can try again.

### Edge Cases

- If access expires or changes during loading or export, clear restricted content, ignore late results and follow existing session or access-denied behavior.
- If inventory changes between viewing and exporting, the file can reflect a newer plan. Never promise a frozen snapshot.
- Long names, fractional amounts and multi-line messages must remain readable without page-wide horizontal scrolling.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** Preserve Owner-only navigation, direct access and Today entry. Employees must receive no purchase summary, recommended order quantities, messages or exports, including through shared views. Enforce access at the data source as well as in navigation.
- **FR-002** Show the supplied generation date and time, desktop supplier and item totals, and cards in supplied order. Include supplier name, phone, delivery days, product name, recommended quantity with Ukrainian unit and a textual «Терміново» marker only for flagged items.
- **FR-003** Use the purchasing service’s recommendations unchanged. Current stock and consumption forecasts inform its decisions. Keep numeric stock and forecast details in existing inventory views. Explain consumption, delivery time, stock and package rounding briefly on desktop.
- **FR-004** Follow [desktop d03 and mobile m07](../../docs/design/index.md) in the existing shell. Use Ukrainian, keyboard-accessible controls with descriptive names and visible feedback. Place the message preview beside desktop cards and keep mobile actions reachable below stacked cards above navigation.
- **FR-005** Support per-card copy, desktop supplier selection with matching read-only preview and copy, and mobile copy-all. Confirm copying only on success. Copying never sends a message.
- **FR-006** Download the service’s UTF-8 CSV including supplier, phone, delivery days, product, quantity, unit and urgency. Offer desktop printing of the displayed list. Never present an error response as a file.
- **FR-007** Distinguish loading, empty, recoverable error and denied access. Allow manual retry of failed reads and exports. Prevent actions on missing or unauthorized data.
- **FR-008** In mock-first use, share the existing inventory across Stock, Receiving, Shift Closing, Today and Purchase. Demonstrate changed recommendations after each relevant confirmed operation and unchanged results after rejection. Keep messages and exports consistent without duplicating forecasting rules.

### Key Entities

- **Purchase plan** — generation time, totals and ordered supplier groups for one calculation.
- **Supplier group** — supplier identity, contact, delivery lead time, prepared message and recommended items.
- **Recommendation** — product identity, name, quantity, unit and urgency.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** From Today, an Owner reaches the list in one action and can identify an urgent product, quantity and delivery time on both desktop and mobile.
- **SC-002** For an unchanged plan, 100% of recommended items match their supplier, quantity, unit and urgency in the list and CSV. Single-supplier copies include zero other suppliers’ messages.
- **SC-003** No restricted data reaches Employees or signed-out visitors in direct access, dashboard, export or session-change checks.
- **SC-004** After service recovery, one retry restores the list. Both a receipt and a shift closing produce the expected updated results on the next visit in controlled examples.

## Assumptions

- The use case covers list generation and CSV export. The designs add copying and desktop printing. Supplier selection changes the preview only. Quantity editing, item selection, confirmation, sending, order tracking, payments and inventory writes are outside scope.
- Today counts low-stock products and suppliers. Purchase calculates replenishment needs separately. Use each view’s own totals. The desktop design mentions a perishables cap absent from the current calculation. Omit that claim pending agreement.
- The [API comparison](../../API-DIFFERENCES.md) predates the completed screens. The adjacent backend purchase schema supplies no per-item stock or forecast fields. Its Today flow appears to build a purchase banner without a role check. Verify Employee data exclusion before live use.
- The maintainer approved the provisional contract for MSW development only. Backend agreement remains outstanding and is required before live integration.
