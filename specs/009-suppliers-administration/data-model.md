# Supplier data and transitions

| Field | Rule |
|---|---|
| id | Stable service-assigned positive integer. Use as row key and product reference. Never reuse archived IDs. |
| name, phone | Required nonblank strings up to 120 and 40 characters respectively. Check lengths before stripping outer whitespace on save. No phone pattern or uniqueness check. |
| deliveryDays | Required integer ≥ 1. Keep draft text until validated. |
| deliveryNote | Optional string up to 255 characters. Display missing or null as empty. Omit empty input on create and full replacement. |

**Inventory.** Add an archived supplier ID set to each fresh mock inventory. Keep all supplier records and historical product links. Expose active suppliers in ascending ID order through mockSuppliers. Create appends one fresh identity. Edit replaces fields for the active ID and synchronizes existing product projections. Archive marks only the supplier ID after checking every linked product with isArchivedProduct. Missing or archived targets fail before changes. Validate authorization, proof and applicable inputs before mutating. Never change product IDs, supplier assignments, quantities, batches or movement history.

**Page.** Loading leads to list, empty or retryable read error. A create/edit draft or named confirmation enters a single pending state. Ignore stale reads after navigation or refresh. Cancel before submission changes nothing.

- Expected status and valid body (matching ID on edit), or bodyless 204 for archive, confirms success. Close, announce and refresh. A refresh failure offers read retry only.
- Definite rejection keeps correctable drafts, maps field errors and explains unmapped errors. Refresh unavailable records. Handle access loss centrally.
- Transport loss after dispatch, ambiguous server failure or unexpected success shape means uncertain outcome. Warn, block resubmission until fresh review and require a new intentional action. Never infer success from a matching name or replay a mutation.
