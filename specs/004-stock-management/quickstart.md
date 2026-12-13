# Stock validation after implementation

Use Node 24.15.0, npm 11.12.1 and the project Playwright browser. From the repository root run `npm ci` if needed, then `VITE_USE_MOCKS=true npm run dev` for interactive inspection. Use existing mock Employee and Owner accounts.

1. Open both Stock routes signed out. Expect login. Sign in and open «Склад». Check global counts and [display mappings](data-model.md). Employee navigation excludes purchase and administration. Direct Owner routes redirect Employees home.
2. Search for a fixture name, select a category, then «Усі». Confirm the search remains and counts stay global. Force no matches, clear both controls and open a product. Compare supplier, measures, first batch, warnings and movements with the fixture. Follow «Склад». Repeat from /stock/42.
3. In focused tests delay old responses, switch filters or IDs and verify the newest result persists. Simulate expiry, denial, missing detail, empty sections and transient failures. Expect login, protected content hidden on denial, a back link on missing detail and recovery with one retry.
4. Run `npm run test:unit -- stock ProductPage AppRouter UnauthorizedRouting` with the planned test names. Run `npx playwright test --project=dev stock.spec.js` using the configured test server. Check both roles at desktop and mobile sizes. Inspect temporary screenshots outside tracked files against d02, m03 and m04. Keep existing snapshots unchanged.
5. Require `npm run verify` at completion for lint, format, unit/component tests, build, browser journeys and existing visual regression.
