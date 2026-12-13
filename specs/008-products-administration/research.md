# Product administration decisions

Source review on 2026-12-12, without a running backend. Paths below refer to the sibling zapasok checkout under `src/main`. [API.md](../../API.md#products) matches the operations. The placeholder and missing-schema observations in [API-DIFFERENCES.md](../../API-DIFFERENCES.md#business-endpoints-and-browser-routes) predate the current frontend and sibling source review.

| Decision | Evidence and rationale | Alternative considered |
| --- | --- | --- |
| Use Stock summaries for editing | ProductController delegates search to ForecastService and CatalogService. Summaries carry every editable value and supplier ID. Some mock details are absent. | A detail request per row adds no editable fields. |
| Allow stocked unit edits | CatalogService.updateProduct and CatalogModelMapper update the unit in place without touching batch or movement quantities. | Blocking or converting quantities would change business behavior. |
| Omit cleared shelf life on full PUT | openapi-product.yaml makes the integer optional, minimum 1. The nullable Java value, default MapStruct update and nullable V1 schema imply omission clears it. | Explicit JSON null is unspecified. Generated mapper and runtime round trip remain unverified. |
| Submit current consumption, including zero | CatalogModelMapper maps initialDailyConsumption to dailyConsumption on both writes. | A separate historical initial value is unavailable. |
| Archive with any balance | CatalogService.archiveProduct marks an active product archived. Active lookups exclude it. | No stock check, hard delete, restore or supplier-style 409 applies. |
| Reuse session, inventory and supplier data | SecurityConfig restricts supplier reads and writes to Owners. SupplierController and CatalogService return active suppliers in ID order. Shared fixtures already serve the other workflows. | A parallel catalog or supplier administration would duplicate state and expand scope. |

## Contract differences before live integration

- Product OpenAPI omits POST 404 despite requireActiveSupplier. Missing products and suppliers both produce 404 with BAD_REQUEST in GlobalExceptionHandler. PUT alone cannot distinguish them. API.md and ProductControllerFeatureTest also cover 415 omitted from product write responses.
- Stock permits omitted or null optional read values. Keep that tolerance for summaries. Supplier deliveryNote is optional in the backend schema. Confirm null serialization, validation codes, session/CSRF compatibility and the shelf-life round trip with the backend team before live use. No agreement has been recorded.
