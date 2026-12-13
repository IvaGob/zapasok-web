# Feature 009 research

| Decision | Evidence and rationale | Alternative considered |
|---|---|---|
| Reuse Feature 008’s active lookup and reference its inline response item. | API.md and sibling `../zapasok/src/main/resources/openapi/openapi-supplier.yaml` match on methods and successes. SupplierController delegates to CatalogService, which orders active records by ID. API-DIFFERENCES.md describes an earlier checkout missing those schemas. | A second GET or supplier response definition risks drift. No query or detail endpoint is needed. |
| Use full PUT and omit an empty note. | CatalogModelMapper strips name and phone, maps the note directly and preserves identity. The entity permits null. Feature 008 accepts missing or null notes while backend OpenAPI allows omission or string only. Mock omission clears on replacement. | Sending explicit null conflicts with the request schema. Confirm omission clears and agree response nullability before live use. |
| Let the service decide archival at submission. | CatalogService checks active product existence regardless of quantity before setting archived. SupplierControllerFeatureTest covers unused success and active conflict. Archived-only success follows from that predicate. | A UI precheck can be stale. Deleting records loses history. |
| Use a single inventory per scenario. | receiptHandlers seeds supplier copies, productAdminHandlers stores summary and detail projections, purchaseHandlers reads mockSuppliers. First receipt may synthesize details from static seeds. | A separate store or updating only the directory leaves stale projections. |
| Follow Products UI and submission conventions. | The use case and route/component diagrams assign administration to Owners. The design index supplies only the design system for this page. | Extra libraries, generic CRUD infrastructure and new navigation add no MVP behavior. |

## Contract differences and agreement

GlobalExceptionHandler maps missing active records to 404 `BAD_REQUEST`, validation to 422 `VALIDATION_FAILED` with arrays per field, and unsupported media to 415, omitted from supplier OpenAPI. Include 415 for JSON writes provisionally. Use 409 `SUPPLIER_HAS_ACTIVE_PRODUCTS` only for the linked-product refusal. Keep session and CSRF behavior from the frontend authentication contract despite the outstanding differences in API-DIFFERENCES.md.

These conclusions use static source and test inspection. Confirm note clearing, response serialization, error coverage and authentication compatibility with the backend team before live integration. No agreement or live test is claimed.
