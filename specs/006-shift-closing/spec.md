# Feature Specification: Shift Closing (Закриття зміни)

**Feature** 006-shift-closing · **Created** 2026-12-12 · **Status** [Maintainer approved for mock-first MVP development](tasks.md)

**Input** Employees and Owners need to record usage and spoilage together at shift end and verify the resulting inventory.

## User Scenarios & Testing

### User Story 1 - Record a shift (Priority: P1)

A staff member reviews current stock, enters quantities and confirms the shift in one action. This is the core daily workflow.

**Independent test** Open Зміна with a populated inventory and complete a mixed shift.

1. **Given** a signed-in Employee or Owner, **when** they open Закриття зміни, **then** they see the current date, available operator identity, products, units, balances and paired Використано and Зіпсовано controls.
2. **Given** three products, **when** they enter 1,5 л used and 0,5 л spoiled for one and 2 шт used for another, **then** the summary shows two of three filled and one spoiled position.
3. **When** they press Зберегти зміну twice while saving, **then** only one save starts. **Given** a valid confirmation, **then** show the returned time, operator, processed and spoiled position counts and retire the submitted draft.

### User Story 2 - Correct errors safely (Priority: P1)

Staff need to know whether they can correct entries or must check inventory first to avoid double deductions.

**Independent test** Exercise the same two-product draft with each outcome separately.

1. **Given** invalid input, **when** saving, **then** identify the affected product and field before any submission.
2. **Given** stock changed and the second product now has insufficient stock, **when** the shift is rejected, **then** show the error on that row, preserve both entries and allow explicit correction and resubmission. Neither product changes.
3. **Given** a lost response after submission, **then** warn that the shift may have been saved, direct the user to check Stock and movement history, and prevent immediate replay. Show neither success nor definite rejection.

### User Story 3 - Verify inventory (Priority: P2)

Staff need current figures for the next shift and purchasing decisions.

**Independent test** Start with a product holding 5 л across two batches and a known low-stock threshold crossed at 3 л.

1. **When** a shift using 1,5 л and spoiling 0,5 л is confirmed, **then** reopening Склад and product details shows 3 л, updated batches and separate usage and spoilage movements totaling the respective amounts.
2. **When** staff open Сьогодні, **then** the affected low-stock entry and alert totals reflect the refreshed inventory. Unrelated products remain unchanged.

### Edge Cases

- While loading, on an empty list or after a read failure, explain the state and prevent saving. Allow retry of a failed read.
- A product may be depleted exactly, removed or changed since loading. Show a clear rejection for unavailable products and preserve correctable entries.
- A failed refresh after confirmation leaves the shift confirmed. Offer another read without repeating the save.

## Requirements

### Functional Requirements

- **FR-001** Protect `/shift` for Employees and Owners. Redirect anonymous or expired sessions to `/login` through existing session handling. Preserve Owner-only navigation and permissions.
- **FR-002** List active inventory products once each, with current availability in кг, л or шт. Use Ukrainian, accessible product-specific labels, keyboard and touch controls, and visible feedback on mobile and desktop. Distinguish positive spoilage from input errors.
- **FR-003** Count rows with an explicit quantity as filled and rows with positive spoilage as spoiled. Omit untouched rows. Require at least one filled row. Supply both quantities for each included product, treating the untouched companion as zero. Accept nonnegative decimal numbers including zero and Ukrainian comma input. Reject malformed, negative or nonfinite values. Apply no receipt minimum or whole-piece restriction.
- **FR-004** Let staff review the summary and confirm with Зберегти зміну. Submit all included products together once, block concurrent saves and never automatically retry. Require a complete, valid confirmation before reporting success.
- **FR-005** Distinguish a failure before sending, a definite refusal and an unknown result. Explain access and validation failures, associate indexed errors with submitted rows and retain correctable values within the session. Treat transport loss after dispatch, ambiguous server errors and unusable success responses as uncertain. Never assume a repeated save is harmless.
- **FR-006** Leave active-product checks, combined availability, deductions and movement creation to the inventory service. A validation rejection affects the entire shift. On success the service allocates usage then spoilage against earliest-expiring batches first, recording movements per affected batch. Zero quantities create no movements.
- **FR-007** Use fresh inventory, history and Today data on subsequent visits, including changes from earlier receipts. Never infer balances, alerts or forecasts from confirmation counts. After uncertainty, allow fresh reads without assuming either outcome.

### Key Entities

- **Shift entry** links one active product to used and spoiled amounts in its existing unit.
- **Shift confirmation** identifies the closing instant, operator, number of submitted positions and number with positive spoilage.
- **Inventory movement** records usage or spoilage for a product and batch with quantity, time and operator.

## Success Criteria

### Measurable Outcomes

- **SC-001** Both roles complete the mixed-entry scenario at mobile and desktop widths in all four combinations without horizontal page scrolling. Anonymous access always leads to login.
- **SC-002** Empty and invalid drafts send zero saves. Repeated activation during one pending save sends exactly one. All correctable entries survive rejection and uncertain outcomes trigger zero automatic resubmissions.
- **SC-003** In the confirmed example, Stock, batch balances, movement totals and Today agree on first revisit. In the rejected example, all original balances and history remain intact.
- **SC-004** In separate rejection and lost-response checks, staff can identify from the message alone whether to correct the draft or verify stock first.

## Assumptions

- The [design index](../../docs/design/index.md) supplies only the mobile m06 screen. Adapt its list, counts and single confirmation action to the existing desktop shell and design system. No separate dialog, shift opening, date editing, remaining-balance entry or manual batch choice.
- The screen shows zero defaults. The contract permits explicit zero pairs and requires a nonempty list. The distinction between untouched and explicitly filled rows is an MVP presentation assumption.
- [API.md](../../API.md) summarizes the operation. [API-DIFFERENCES.md](../../API-DIFFERENCES.md) predates the completed inventory screens. The sibling backend's shift schema and InventoryService clarify that counts represent positions and that combined excess is reported against usage even when spoilage contributes. Explain the combined limit on that row. No duplicate protection across submissions is promised.
- Mock-first work may proceed under a provisional contract. Backend agreement is outstanding and required before live integration.
