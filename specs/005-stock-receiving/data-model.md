# Receipt data and transitions

- **Product** comes from GET /api/products. Use id, name, fixed unit (кг, л, шт) and nullable defaultShelfLifeDays. Load the active list without filters. No supplier call.
- **Draft** contains productId, quantity input, receivedDate, optional expiryDate and automatic/manual expiry mode. Require a listed product, finite number ≥ 0.001 and valid calendar dates in YYYY-MM-DD. Expiry may equal receipt and cannot precede it. Omit blank expiry on submission.
- **Suggestion** adds shelf-life days using calendar arithmetic without local time shifts. Leave blank without a date or default. Editing or clearing switches to manual for that product, even when receipt date changes. Changing product resets automatic mode.
- **Confirmation** binds submitted product and unit to [receipt response](../../docs/api/receipt.openapi.yaml) IDs, newStock, daysRemaining and status. Display confirmed balance with product and unit. Do not derive projections.

## Save lifecycle

| Event | User-visible result |
| --- | --- |
| Invalid draft or proof acquisition fails before dispatch | No POST. Show corrections or preparation error. |
| Valid submit | Lock immediately through proof and response. Show progress. |
| Valid matching 201 | Replace pending state with confirmation. A later read failure can retry only that read. |
| 400, 404 or 422 rejection | Keep draft. Map known field codes to Ukrainian errors, otherwise give a form error. Refresh product choices for unavailable products. Allow explicit corrected submission. |
| 401 or 403 | Follow session invalidation on 401. Show denial on 403 and discard rejected proof for a future explicit action. Never replay. |
| Transport loss after dispatch, 5xx, invalid success or other ambiguous result | State that saving is unconfirmed and direct the user to «Склад» before another attempt. Never auto-submit. |

Ignore late results after session change or unmount. Cancellation cannot prove rollback.

## Mock inventory

Clone seeds per browser partition and Vitest scenario. Recreate mutable fixtures between tests. On acceptance append one uniquely identified batch in expiry order, prepend one RECEIVED movement and reflect the same balance and fixture metrics in list and detail. Supply missing detail for touched products. Keep existing filters and attention counts consistent.

Use deterministic fixture outcomes for relevant Today alerts, counts and Owner notice. Match the actual product across seeds and preserve unrelated rows and Employee redaction. Use flour #14 for the shared low-to-sufficient journey and a separate controlled 3 кг seed for SC-004. Keep real forecasting and business decisions on the backend.
