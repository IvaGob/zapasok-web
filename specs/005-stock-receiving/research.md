# Phase 0 — Receiving decisions

| Decision | Evidence and rationale | Alternative considered |
| --- | --- | --- |
| Use unfiltered Stock list and existing detail reads | [Stock](../../docs/api/stock.openapi.yaml) supplies unit, supplier and optional shelf life. Supplier listing is Owner-only. | A supplier picker adds an unavailable Employee dependency. |
| Use the same protected transport in both modes | AuthProvider creates a default client. It removes caller CSRF headers and has no configured business proof callbacks. Reuse its bound proof acquisition for the exact receipt POST. | Passing headers from the page fails. The auth mutation wrapper can retry. |
| Decode receipt errors locally | The auth field allowlist drops receipt keys. Validate problem data before auth-specific filtering, preserving the auth decoder. | Expanding the auth allowlist would affect unrelated forms. |
| Use explicit save confirmation | [m05](../../docs/design/screens/m05_nadkhodzhennia%201.png) illustrates a preview. InventoryService computes metrics on acceptance only. | Local forecasts could mislead. Use calendar days from product data for the editable suggestion. |
| Share small fixture changes | Stock and Today already read on mount. Only some Stock products have detail fixtures. Some Today IDs denote different products. | A global mutable store leaks between tests. Rebuilding the dashboard from Stock would replace unrelated data. |

## Contract differences and live dependencies

- [API-DIFFERENCES.md](../../API-DIFFERENCES.md) predates working Stock and Today reads. The sibling backend checkout includes `src/main/resources/openapi/openapi-receipt.yaml`, `common-components.yaml`, ReceiptController and InventoryService. InventoryControllerFeatureTest expects 201 and 422. This is source inspection only.
- [API.md](../../API.md) describes a new batch. The wire response supplies batchId and movementId with metrics. Fetch detail for full records. The Java service input uses @Positive for quantity. Follow the documented and OpenAPI minimum 0.001 and confirm enforcement before live use.
- Backend receipt YAML omits operation security. Apply documented roles and [session/CSRF](../../docs/api/authentication.openapi.yaml). Confirm cookie/session compatibility, problem codes and field arrays, safe numeric IDs and the minimum with backend owners before live integration. No backend approval or idempotency guarantee is recorded.
