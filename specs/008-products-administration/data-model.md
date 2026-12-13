# Catalog data and transitions

## Records

- **Product** — use Stock summary ID, name, category, unit, supplierId, packageSize, optional defaultShelfLifeDays and dailyConsumption. Bind the latter to initialDailyConsumption on both writes. Use [contract constraints](../../docs/api/products.openapi.yaml) and [FR-003](spec.md). Keep blank separate from zero. Omit cleared shelf life. Display Ukrainian labels for the existing enums.
- **Supplier** — clone the existing supplier seeds and Purchase phone data once per inventory. Reuse ID, name, phone, deliveryDays and optional deliveryNote for future lookup. Expose only active choices and project only ID, name and delivery days into Stock detail. Disable saving when no supplier is selectable and offer retry on read failure.
- **Inventory** — register handlers in browser.js and sessionFixture.js against the same createMockInventory instance per partition and a fresh one per test. Validate session, Owner, CSRF for writes, payload and active references before committing any change.

## Shared effects

Create a unique ID and zero balance with empty batches and movements. Edit summary and detail together, supplying missing fixture detail when needed. Preserve quantities, IDs and history without conversion. Archive by retaining the record internally and filtering active reads, counts, detail, Receipt and Shift targets, Purchase groups and CSV. Use existing eligibility and metric helpers. Update linked Today entries and totals only where applicable. Some Today seed IDs overlap unrelated products, so verify identity before linking fixtures and preserve unrelated alerts. Avoid parallel catalog storage or new forecasting.

## Submission outcomes

- Opt in through the existing client only for same-origin POST /api/products and PUT or DELETE /api/products/{id} with one canonical product ID segment. Exclude query variants, extra segments, other verbs and foreign origins from the extension. Retain existing auth, receipt and shift behavior, cookie credentials, same-session proof and centralized 401 handling.
- Lock synchronously before proof acquisition through completion. Proof failure means no dispatch. For definite rejection retain correctable input, map known fieldErrors to accessible fields and show safe Ukrainian feedback for other failures. Offer a read after stale references. Never infer the missing resource from PUT 404 alone.
- Confirm only a valid 201 summary, matching 200 summary or empty 204 respectively. End the submission before refreshing. Retry failed reads only.
- Treat lost responses, post-dispatch interruption, server failures and invalid success payloads as uncertain. Explain that the operation may have succeeded. Offer a read to check the catalog before a new explicit submission. Never automatically replay or assume idempotency.
