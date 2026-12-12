# Verification after implementation

From the repository root with the project Node version, locked dependencies and Playwright browsers installed, run `VITE_USE_MOCKS=true npm run dev`. Use the existing mock sign-in fixtures. Start each independent scenario with fresh inventory and keep the same session across pages within a journey.

1. As Owner, filter by partial name and category, clear filters and create a product with an active supplier, zero consumption and blank shelf life. Check one result, zero stock and Receiving selection.
2. Edit a stocked product’s unit and supplier, clear an existing shelf life and preserve consumption. Check Stock detail, Receiving and Shift against [shared effects](data-model.md). Compare quantities and history. Inspect relevant Today and Purchase entries.
3. Cancel then confirm archival by name. Verify removal from active reads, selectors and eligible exports. Check retained records in mock tests.
4. Exercise rejection, uncertain dispatch and failed refresh with controlled responses. Verify retained input and request counts. As Employee verify shared reads, hidden navigation, home redirect and direct supplier/write denial with valid proof for writes. Signed-out navigation reaches login.

Run `npm run test:unit -- product` for focused tests and `npx playwright test tests/e2e/products.spec.js --project=dev` for the planned Owner journey. Inspect temporary desktop and mobile screenshots outside baseline directories. Finish with `npm run verify` and record actual outcomes only.
