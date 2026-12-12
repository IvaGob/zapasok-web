# Purchase data and state

Use the [wire fields](../../docs/api/purchase.openapi.yaml) directly. Validate before rendering.

- **Plan** — parseable `generatedAt`, nonnegative integer `suppliersCount` and `itemsCount`, ordered `suppliers`. Check totals against group and item counts. Empty means both totals are zero and there are no groups.
- **Supplier** — unique safe integer `supplierId`, nonblank `supplierName`, `phone` and `formattedMessage`, nonnegative integer `deliveryDays`, ordered nonempty `items`. Preserve original text and whitespace.
- **Item** — safe integer `productId`, nonblank `productName`, finite positive `quantity`, `unit` (KG, L, PCS) and boolean `urgent`. Localize numbers and units without changing precision or computing demand.

On entry or retry, load the current plan. Resolve to ready, empty, denied or recoverable error. Select the first supplier on success. Selection affects only the desktop preview. Copy and export track pending and feedback independently. Keep a usable plan after ordinary action failures. On access loss clear the plan and selection, cancel requests and suppress late results. Store no purchase data across sessions.
