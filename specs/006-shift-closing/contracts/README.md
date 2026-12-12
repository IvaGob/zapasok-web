# Shift interfaces

[Provisional OpenAPI](../../../docs/api/shift.openapi.yaml) defines the only new operation. Use the same client and payload in mock and live modes. See [discrepancies](../research.md#contract-reconciliation).

Reuse [Stock](../../../docs/api/stock.openapi.yaml) for GET /api/products and GET /api/products/{id}, and [Today](../../../docs/api/today.openapi.yaml) for GET /api/today. Confirmation contains no balances. Refresh through existing reads on subsequent visits.
