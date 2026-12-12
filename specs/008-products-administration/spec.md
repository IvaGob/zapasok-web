# Feature Specification: Products Administration

**Feature** `008-products-administration` · **Created** 2026-12-12 · **Status** [Approved for mock-first MVP development](tasks.md#phase-1--setup)

**Input** Owner management of the shared zapasOk product catalog for the working MVP.

## User Scenarios & Testing

### User Story 1 - Find an active product (Priority: P1)

An Owner needs to identify the right product before changing it.

**Independent test** Sign in with each role and open `/products` directly and through navigation where available.

1. **Given** active products across categories, **when** the Owner combines a partial name and category, **then** only matching products appear with name, category, unit and supplier. Clearing both restores all active products.
2. **Given** an Employee, **when** they navigate directly, **then** they return to Today (`/`), see no administration link and cannot change products. Shared Stock, Receiving and Shift Closing reads still work.
3. **Given** a signed-out visitor, **when** they open the page, **then** they reach `/login`.

### User Story 2 - Create and correct a product (Priority: P1)

An Owner needs to make a product available for receiving and correct catalog details without recording a stock movement.

**Independent test** Create a product with an active supplier, then separately edit a stocked product.

1. **Given** valid entries and blank shelf life, **when** creation succeeds, **then** one product appears with zero stock and is selectable in Receiving.
2. **Given** a stocked product, **when** the Owner opens it, **then** all editable values are prefilled. Changing its name, supplier and shelf life updates the same product in Stock and applicable selectors after refresh. Balances and history stay intact.
3. **Given** invalid entries or a supplier that became inactive, **when** saving is rejected, **then** the Owner sees actionable feedback, retains correctable values and can explicitly resubmit after correction.

### User Story 3 - Archive a product (Priority: P2)

An Owner needs to retire a product while retaining inventory records.

**Independent test** Cancel and then confirm archival of a product with remaining stock.

1. **Given** a named product, **when** the Owner cancels confirmation, **then** nothing changes.
2. **Given** confirmation, **when** archival succeeds, **then** the product disappears from active lists and selectors, its active detail becomes unavailable and its underlying stock and history remain intact.

### Edge Cases

- Distinguish loading, an empty catalog, no matches and failed reads. Offer filter clearing or read retry as appropriate.
- If no active supplier is available, explain why saving is unavailable. Allow reloading failed supplier reads.
- If a product disappears during editing or archival, explain the stale selection and offer a refresh. A missing supplier can also cause an edit failure. Avoid claiming which record disappeared without evidence.
- If confirmation is lost, explain that the change may have succeeded and offer a catalog check before any further submission. A refresh failure after confirmed success must never prompt a repeat write.

## Requirements

### Functional Requirements

- **FR-001** Preserve the Owner-only route and navigation. Enforce Owner access for every change and supplier lookup, including direct requests. Preserve both roles’ shared product reads and existing session expiry handling.
- **FR-002** List active products using Stock search rules. Match a trimmed, case-insensitive name substring and optional exact category together. Keep catalog totals distinct from filtered results.
- **FR-003** Create and fully edit only the fields below. Require every field except shelf life. Allow clearing shelf life. Preserve unchanged values, including zero consumption.

| Field | Accepted value |
| --- | --- |
| Name | Contains a non-whitespace character, at most 120 characters |
| Category | Dairy, coffee, bakery, syrups, packaging or grocery |
| Unit | Kilograms, litres or pieces |
| Supplier | One existing active supplier |
| Package size | At least 0.001 |
| Initial daily consumption | At least zero. Prefill edits from current daily consumption |
| Default shelf life | Blank or a whole number of days from 1 upwards |

- **FR-004** Confirm archival by product name and explain removal from active use, including any remaining balance. Allow archival regardless of balance. Exclude permanent deletion, restoration, archived browsing, supplier management and custom categories or units.
- **FR-005** Allow one pending submission per action, including repeated taps. Show success only on confirmation. Map authoritative validation errors to fields where identifiable. Explain access denial safely. Rejection must leave shared data unchanged. Never automatically replay an uncertain change or assume repeated submissions are safe.
- **FR-006** Reflect confirmed changes on the next relevant read in administration, Stock list and details, Receiving, Shift Closing and other existing active product views. Respect each view’s eligibility rules. Never rewrite batches, movements or balances, including on unit changes.
- **FR-007** Provide accessible Ukrainian labels, errors and keyboard-operable controls. Keep all actions usable on desktop and mobile without page-wide horizontal scrolling.

### Key Entities

- **Product** has a stable identity, the fields above and active or archived status. Inventory records remain associated by identity.
- **Supplier** provides an active choice shared across products. Its details are read-only here.

## Success Criteria

### Measurable Outcomes

- **SC-001** At both desktop and mobile widths, an authenticated Owner can find, create, edit and archive a product without assistance, with each confirmed change visible on the next applicable read.
- **SC-002** Across all three actions, repeated activation while pending produces one submission, rejected actions change zero records and uncertain outcomes trigger zero automatic resubmissions.
- **SC-003** All tested Employee changes are denied. Both roles retain their existing inventory workflows. All pre-existing batch quantities, movement records and balances survive edits and archival.

## Assumptions

The use-case and route diagrams assign product management to the Owner. The [design index](../../docs/design/index.md) supplies neither desktop nor mobile administration screens. Follow the existing shell, design system and Stock conventions, prioritizing usable workflows over pixel matching.

Mock-first work may proceed against a documented provisional contract under the requested Feature 008 exception to the constitution’s prior approval rule. Backend agreement remains required before live integration. No agreement is recorded.
