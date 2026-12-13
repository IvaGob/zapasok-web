# Feature Specification: Suppliers Administration

**Feature** `009-suppliers-administration` · **Created** 2026-12-13 · **Status** [Approved for mock-first MVP development](tasks.md#phase-1--setup)

**Input** Owners maintain one supplier directory so staff see consistent supplier details across inventory workflows.

## User Scenarios & Testing

### User Story 1 - Review active suppliers (Priority: P1)

An Owner checks contact details and delivery lead times before ordering.

**Independent test** Open Suppliers with active and archived records, then with an empty directory.

1. **Given** an Owner, **when** the directory opens, **then** show active suppliers in ascending identifier order with name, phone, delivery time in days and any note.
2. **Given** no active suppliers, **when** loading finishes, **then** explain the empty state and offer creation.
3. **Given** an Employee, **when** navigating directly to `/suppliers`, **then** return to Today at `/`, hide Owner navigation and deny all directory operations. Signed-out visitors go to `/login`.

### User Story 2 - Add and correct supplier details (Priority: P1)

An Owner registers a supplier for product selection and keeps existing delivery details current.

**Independent test** Create without a note, then edit a supplier linked to a stocked product included in Purchase.

1. **Given** valid details, **when** creation is confirmed, **then** one new supplier appears in the directory and the Products supplier choices on next load.
2. **Given** an existing supplier, **when** editing, **then** prefill its details. Confirming changes updates the same record, including adding or clearing a note. Cancelling leaves it unchanged.
3. **Given** a confirmed edit, **when** Products, Stock, Receiving and Purchase reopen, **then** each shows the updated details it already displays for that supplier. Employees retain their existing shared views.
4. **Given** rejected input, **when** the Owner corrects the indicated fields, **then** retain other entries and allow a deliberate resubmission.

### User Story 3 - Retire a supplier safely (Priority: P1)

An Owner removes obsolete suppliers from future selection without disrupting existing products.

**Independent test** Compare suppliers with no products, only archived products and at least one active product.

1. **Given** an archive action, **when** the confirmation names the supplier and the Owner cancels, **then** nothing changes.
2. **Given** no active links, **when** archival succeeds, **then** remove the supplier from the active directory and future product choices while retaining historical links.
3. **Given** an active link, including one added after confirmation opened, **when** archival is refused, **then** explain that active products use this supplier and keep the supplier and products unchanged.

### Edge Cases

- Distinguish loading, empty results and read failure. Offer a safe reload after failure.
- For a missing or already archived record, explain that it is unavailable and offer to refresh the directory. Never recreate it implicitly.
- On lost access, follow existing session expiry or access-denied behavior. Do not show success or resubmit after sign-in.
- If a response is lost, malformed or otherwise inconclusive, warn that the change may have occurred. Offer a fresh read and require review before another intentional attempt. A failed refresh after confirmed success must not suggest repeating the write.

## Requirements

### Functional Requirements

- **FR-001** Restrict listing, creation, editing and archival to Owners as in Story 1. Preserve existing session protections and shared inventory access.
- **FR-002** Use the active directory in Story 1. Exclude search, filters, archived browsing, restoration, permanent deletion, cascading changes and product reassignment in this workflow.
- **FR-003** Require nonblank name (up to 120 characters), nonblank phone (up to 40) and whole delivery days of at least 1. Allow an optional note up to 255 characters. Accept the stated limits and reject overlong, missing or invalid values. Impose no extra phone format or uniqueness rule.
- **FR-004** Apply Story 2 to creation and editing. Respect the service’s final validation, associate errors with fields where possible and explain other failures at form level.
- **FR-005** Require explicit named confirmation and enforce Story 3 using the service’s current active-product decision.
- **FR-006** Allow one pending submission at a time. Show pending feedback, distinguish confirmed, rejected and uncertain outcomes and never automatically repeat a write. Rejections preserve correctable input and all shared records.
- **FR-007** Share confirmed changes across the four views in Story 2 on next read. Preserve product associations, balances, batches and movement history through every operation.
- **FR-008** Follow Products Administration on desktop and mobile. Provide Ukrainian labels, keyboard-operable controls and accessible feedback. On close, return focus to the opener or a logical remaining control if the row disappeared.

### Key Entities

- **Supplier** has a stable identity, contact details, delivery lead time, optional instructions and active or archived status.
- **Product association** connects a product to its supplier. Only active products prevent supplier archival, regardless of stock quantity.

## Success Criteria

### Measurable Outcomes

- **SC-001** An authenticated Owner can list, create, edit and archive an unused supplier on both desktop and mobile without horizontal page scrolling or lost keyboard focus.
- **SC-002** All four relevant views reflect confirmed supplier changes on next read with zero unintended changes to inventory or history.
- **SC-003** All three archival cases yield the expected outcome. No rejected or cancelled operation changes shared data.
- **SC-004** Repeated activation during a pending operation produces one submission. Uncertain outcomes produce zero automatic retries and no false success.
- **SC-005** Employees and signed-out users complete zero supplier administration operations.

## Assumptions

No dedicated supplier screens are supplied. The existing Products experience and design system guide both layouts. Delivery days measure lead time. The documented directory offers no search or filter parameters.

The requested mock-first exception permits provisional work before backend agreement. Live integration remains out of scope pending explicit agreement. No backend approval is recorded.
