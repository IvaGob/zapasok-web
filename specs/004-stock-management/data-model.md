# Stock read model

Use the [contract](../../docs/api/stock.openapi.yaml) for exact fields and required types.

- **ProductListRs** has global totalCount and attentionCount plus matching items. Display items.length as shown. Zero total means empty inventory. Positive total with no rows means no matches.
- **ProductSummaryRs** links by id to **ProductDetailRs**. Both expose name, category, unit, currentStock, dailyConsumption, daysRemaining and status. Summary adds nearestExpiryDate. Detail contains supplier name and deliveryDays, batches and recentMovements.
- **BatchItemRs** carries receipt and optional expiry dates, status, remainingQuantity and initialQuantity. Keep FEFO order. Use supplied quantities for a CSS fill proportion only, bounded to the track. Skip the fill for an invalid denominator. Always show text.
- **StockMovementItemRs** uses the parent unit, quantity, createdAt and performedBy. Map RECEIVED / USED / SPOILED to Надійшло / Використано / Зіпсовано. Preserve service order.
- Map OK / LOW / CRITICAL / EXPIRING / EXPIRED to Норма / Мало / Критично / Спливає / Прострочено. Format KG / L / PCS as кг / л / шт. Localize decimals and dates without shifting calendar dates. Display absent estimates and dates as «—». Never default unknown status to OK.
- Validate response shape, safe IDs and requested detail identity before display. Loading resolves to content, empty, denied (403), unavailable detail (404) or failure. Keep batch and movement emptiness independent. Map invalid parameters to their controls where applicable. Session loss follows AuthProvider. Temporary failures allow one-click retry.
