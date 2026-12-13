# Feature 009 validation guide

Run from the repository root after the corresponding slice exists. Use Node 24.15.0, npm 11.12.1, installed project dependencies and the existing Playwright browser setup. Use `npm ci` for a clean installation if needed. For interactive inspection run `VITE_USE_MOCKS=true npm run dev` with the development Owner fixture. No backend required.

## Staged verification

Use Ralph’s existing staged profile, routine lint and formatting, and the following focused checks. Each Vitest row lists filters for `npm run test:unit --`. Create fresh inventory per test and share it across that test’s handlers.

| Slice | Checks and expected result |
|---|---|
| T001 | `SuppliersAdminPage AppRouter productAdmin` checks active ordering, empty/error recovery and Owner boundaries. |
| T002 | `supplierAdmin SuppliersAdminPage client.test client.http` checks creation, protected requests, validation and single submission. |
| T003 | T002 filters plus `productAdmin receiptHandlers purchaseHandlers ProductsAdminPage StockPage ReceivePage PurchasePage`. Check next-read consistency, cleared note and first receipt after rename. Run `npm run build` at this integration milestone. |
| T004 | T002 filters plus `productAdmin purchaseHandlers`. Exercise all three archival cases, historical references and keyboard focus. |
| T005 | Run the focused journey below during development. Ralph’s independent final gate runs `npm run verify` once including existing visual regression. Outside Ralph run that command once at completion. |

## Browser journey

Run `npx playwright test --project=dev tests/e2e/suppliers.spec.js` with the Playwright ports free. Follow the isolated session setup in `tests/e2e/products.spec.js`.

1. Sign in as Owner. Open Suppliers, create without a note and check Products choices. Edit, add then clear the note and reopen.
2. Rename a linked supplier represented in Purchase. Revisit Products, Stock, Receiving and Purchase. Check displayed values and unchanged inventory. Confirm archival by name and expect a linked-product refusal.
3. Cancel then confirm archival of the unused supplier. Verify disappearance and keyboard focus. Check Employee and signed-out access independently.
4. Inspect temporary Playwright screenshots at desktop and mobile widths for clipping, overflow, labels and focus. Use temporary output only. Preserve all tests, baselines and manifests. No controller changes or intermediate checkpoints.
