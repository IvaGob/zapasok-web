# Feature Specification: Stock Receiving (Надходження)

**Feature** `005-stock-receiving` · **Created** 2026-12-12 · **Status** [Maintainer approved for mock-first MVP development](tasks.md)

**Input** Enable staff to record one incoming product batch and verify the resulting inventory.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Record a delivery (Priority: P1)

As an Employee or Owner, I want to record what arrived in the product’s usual unit so the team can rely on the stock count.

**Why this priority** Recording a batch is the core receiving task.

**Independent test** Open «Прийом» on mobile or «Надходження» on desktop and record a known product.

**Acceptance scenarios**

1. **Given** either signed-in role, **when** I open receiving, **then** I see the Ukrainian form and my usual navigation. Signed-out visitors go to login.
2. **Given** a selected product, **when** I enter the receipt date, **then** I see the product unit and an editable expiry suggestion if shelf life is available. I can clear it.
3. **Given** valid entries, **when** I press «Зберегти надходження» repeatedly during saving, **then** only one receipt is submitted. Confirmation shows the product and resulting stock in its unit only after acceptance.

### User Story 2 - Correct errors safely (Priority: P1)

As a receiver, I need to know whether to correct an entry or check stock before trying again.

**Why this priority** Recording a delivery twice distorts inventory.

**Independent test** Try invalid entries, a rejected receipt and an interrupted save separately.

**Acceptance scenarios**

1. **Given** missing or invalid values, **when** I save, **then** the affected fields explain what to correct and nothing is submitted.
2. **Given** a definite validation rejection, **when** I correct the highlighted entry, **then** other entries remain available and I can submit again explicitly.
3. **Given** a lost or unreadable confirmation, **when** saving ends, **then** I see that the outcome is unknown and am directed to check «Склад» before resubmitting. Nothing is resent automatically.

### User Story 3 - Verify inventory (Priority: P2)

As a team member, I want subsequent stock and dashboard visits to reflect the delivery.

**Why this priority** Staff use these views to decide whether more stock is needed.

**Independent test** Receive a product whose confirmed status changes from low to sufficient.

**Acceptance scenarios**

1. **Given** a confirmed receipt, **when** I revisit «Склад» and product details, **then** I see the updated balance, new batch and receipt movement.
2. **Given** the product no longer qualifies as low, **when** I revisit «Сьогодні», **then** the low-stock list and count reflect that change.

### Edge Cases

- While products load, prevent saving. Distinguish an empty selection list from a load failure and offer reload on failure.
- If a product becomes unavailable, explain why another selection is needed. Access denial shows no success. Session expiry follows the existing sign-in flow without replaying the receipt.
- If a save fails without a definite rejection, treat the outcome as unknown. If refreshing inventory fails, retain the confirmed result and offer to reload the affected view only.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** Both roles must have access at `/receive`. Preserve all existing role restrictions, including Owner-only administration.
- **FR-002** Select one active product from the existing inventory. Show its fixed unit (кг, л or шт). The supplier is already associated with the product. No separate supplier or unit selection is required.
- **FR-003** Require «Продукт», numeric «Кількість» of at least 0.001 and a valid calendar «Дата надходження». Optional «Придатне до» must be a valid date on or after receipt. Accept equal dates and the minimum quantity.
- **FR-004** Suggest expiry from the receipt date plus the product’s default shelf life in days. Explain the suggestion, update automatic values when inputs change and leave expiry blank without a default. Respect manual edits or clearing for the same product.
- **FR-005** Allow one submission at a time, show progress and distinguish confirmed, rejected and uncertain outcomes as in stories 1–2. Preserve correctable entries and associate validation messages with their fields. Never automatically repeat a save.
- **FR-006** Use confirmed inventory figures and current data on return to Stock and Today. The backend owns business validation, balances, coverage and status. A rejected receipt must leave inventory unchanged.
- **FR-007** Follow the [mobile reference](../../docs/design/screens/m05_nadkhodzhennia%201.png), including back navigation, field order and save action. Use the existing desktop shell and design system per the [design index](../../docs/design/index.md). Keep labels, errors and actions accessible by keyboard and touch without horizontal scrolling.

### Key Entities

- **Product** supplies identity, name, unit and optional default shelf life.
- **Receipt** records one product, quantity, receipt date and optional expiry. Acceptance creates one batch and one incoming stock movement.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** All four role and device combinations can complete a receipt on one form and identify the confirmed balance.
- **SC-002** Every invalid case in FR-003 identifies the correction and produces zero submissions. Both date boundary cases (equal and earlier) behave as specified.
- **SC-003** Repeated activation during one successful save produces one batch and one movement. Interrupted saves produce zero automatic resubmissions.
- **SC-004** In a controlled delivery with no other movements, receiving 10 кг against 3 кг yields 13 кг on the next Stock visit. Both Stock and Today reflect the confirmed status on first revisit.

## Assumptions

- The [use case](../../docs/requirements/use_case_zapasok.drawio) covers receiving only. Shift closing, purchasing and catalog changes are excluded.
- No desktop receiving export exists. The mobile example’s six months is illustrative. The [backend reference](../../API.md) provides results after saving and no preview operation. Show confirmed results after saving and omit speculative forecasts or promises about dashboard changes.
- As in Feature 004, provisional data supports mock-first work. Backend agreement is pending and required before live integration.
