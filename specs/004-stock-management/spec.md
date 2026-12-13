# Feature Specification: Stock Management

**Feature Branch**: `004-stock-management`  
**Created**: 2026-12-11  
**Status**: Maintainer-approved for mock-first MVP development (2026-12-11)  
**Input**: Give Employees and Owners a read-only way to find stock, check how long it will last and identify batches expiring first.

## User Scenarios & Testing

### User Story 1 - Check stock at a glance (Priority: P1)

As an Employee or Owner, I open «Склад» to see what needs attention before starting work.

**Why this priority** — The overview answers the daily stock question without opening each product.

**Independent Test** — Open Stock with mixed statuses as each role on desktop and mobile.

**Acceptance Scenarios**

1. **Given** active products, **when** I open «Склад», **then** I see the product and attention counts and can compare quantities, days remaining and named statuses.
2. **Given** an Employee session, **when** I browse Stock, **then** purchase and administration links remain hidden and their direct routes return me to Today. Owners retain their existing navigation.

### User Story 2 - Find a product (Priority: P1)

As a staff member, I want to narrow the list by product name and category.

**Why this priority** — I can find one item in a busy inventory.

**Independent Test** — Use products with similar names in two categories.

**Acceptance Scenarios**

1. **Given** a search with matches in both categories, **when** I select one category, **then** only matching products in that category appear. «Усі» removes the category restriction and retains the search.
2. **Given** no matches, **when** I clear the search and choose «Усі», **then** the full active list returns.

### User Story 3 - Inspect a product (Priority: P1)

As a staff member, I want to see which batch expires first and what recently changed the balance.

**Why this priority** — A product total alone cannot identify the affected batch.

**Independent Test** — Open a product with two differently dated batches and recent movements directly and from the list.

**Acceptance Scenarios**

1. **Given** a selected product, **when** I open it, **then** its identity, supplier, stock measures, earliest-expiring batch and movement history belong to that product.
2. **Given** the detail view, **when** I choose «Склад», **then** I return to the overview even after direct entry.

### Edge Cases

- Distinguish an empty inventory from no matches. Show empty batches or movements independently while retaining available details.
- Show zero as zero. Use a neutral placeholder for missing expiry or unavailable estimates. Never infer a safe status or an expiry date.
- If a product is unavailable, explain this and offer a return to Stock. During rapid searches or navigation, an older response must never replace the current selection.

## Requirements

### Functional Requirements

- **FR-001** — Allow signed-in Employees and Owners to view both `/stock` and `/stock/:id`. Redirect anonymous or expired sessions to `/login`. Preserve Owner restrictions on `/purchase`, `/products` and `/suppliers`.
- **FR-002** — Show supplied total and attention counts. Desktop rows show name, category, balance with unit, daily consumption, estimated days left, nearest expiry and status. Include the shown/total count. Mobile rows show name, balance with unit, days left, status and a detail affordance.
- **FR-003** — Label statuses in Ukrainian («Норма», «Мало», «Критично», «Спливає», «Прострочено») without relying on color. Use Ukrainian dates, decimals and units (кг, л, шт).
- **FR-004** — Combine «Пошук продукту» with one category or «Усі» by default. Keep all supported categories reachable on both layouts. Preserve returned product order and make every returned product reachable.
- **FR-005** — Open details by product ID from each row. Show name, category, supplier, delivery time, balance, daily usage and estimated days left. Provide a visible link back to «Склад».
- **FR-006** — Show «Партії» in supplied earliest-expiry-first order with receipt date, remaining versus received quantity, a visual balance indicator and expiry date or warning where available. Show «Останні рухи» with movement type (received, used or spoiled), quantity, unit, timestamp and staff name.
- **FR-007** — Both screens must distinguish loading, empty, denied access and failed requests. Hide protected data on denial. A temporary failure offers «Повторити» for the same search and category or product without reloading the page.
- **FR-008** — Use Ukrainian, keyboard-accessible controls and the existing responsive navigation. Keep the desktop «Надходження» shortcut to `/receive`. No Stock action changes inventory.

### Key Entities

- **Stock overview** — Active product summaries identified by product ID, with inventory and attention counts.
- **Product details** — One product’s measures and supplier information, linked to its batches and recent movements.
- **Batch** — A receipt with original and remaining quantities and optional expiry information.
- **Movement** — A recorded change to a product balance with its time and responsible staff member.

## Success Criteria

### Measurable Outcomes

- **SC-001** — In all four role and layout combinations, a signed-in user can find a product, open it in one selection, identify the earliest expiring batch and return to Stock without assistance.
- **SC-002** — For a mixed inventory covering all five statuses, every displayed count, measure, status, batch and movement matches the supplied records. No unrelated result survives a combined search and category selection.
- **SC-003** — On each screen, one retry restores the requested content after a temporary outage ends. Empty results never appear as failures.
- **SC-004** — Neither protected screen reveals data when signed out. Employees see zero Owner-only navigation entries on either layout.

## Assumptions

- Follow the [use case](../../docs/requirements/use_case_zapasok.drawio), [routes](../../docs/architecture/frontend_routes_zapasok.drawio) and [design index](../../docs/design/index.md). «Склад» is the existing label for Stock. Use d02 and m03 for the overview. Adapt m04 to the desktop shell using the shared design system because desktop details are missing.
- The references show no user-controlled sorting or paging. Example row counts and category chips do not impose limits. Receiving, shift closing, purchasing, product and supplier administration, and changes to Today are outside scope.
- The inventory service owns matching, counts, balances, consumption, forecasts, expiry classifications, status and batch ordering. Example values do not define business rules.
- [Backend documentation](../../API.md#dashboard-and-inventory) describes shared product reads. [The contract comparison](../../API-DIFFERENCES.md) identifies missing schemas. Provisional data may support mock-first development. Backend agreement remains outstanding and is required before live integration.
