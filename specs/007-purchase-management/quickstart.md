# Purchase validation after implementation

Use Node 24.15.0, npm 11.12.1 and the existing Playwright browsers. From the repository root run `npm ci` if dependencies are absent. Start local development with `VITE_USE_MOCKS=true npm run dev`. Use the existing isolated sign-in fixtures for browser checks.

1. Run `npm run test:unit -- purchase Purchase`. Verify [contract](contracts/README.md) decoding, selection, clipboard rejection, denied and stale downloads, empty and error recovery.
2. In the same mock partition, compare milk #42 before and after a confirmed receipt and then a shift consuming stock. Use fixture quantities that change the recommendation. Reopen Purchase each time and compare items, urgency, messages and CSV. Check an unrelated product, a rejected write and a fresh partition for isolation.
3. Run `npx playwright test tests/e2e/purchase.spec.js --project=dev`. As Owner open Today’s summary, verify two suppliers, copy a selected message and inspect downloaded UTF-8 rows. Check mobile copy-all and desktop print media. As Employee verify no link, redirect to home, no page requests and direct GETs denied. Signed-out access returns to login.
4. Compare temporary Playwright screenshots with [d03 and m07](../../docs/design/index.md). Verify long text, visible actions above bottom navigation and keyboard access. Keep captures outside version control. Preserve approved baselines.
5. Run `npm run verify` for final lint, formatting, unit/component tests, build, browser tests and existing visual regression. Record actual outcomes through Ralph.
