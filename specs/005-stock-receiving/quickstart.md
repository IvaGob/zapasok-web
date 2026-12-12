# Validation after implementation

Use Node 24.15.0 and npm 11.12.1 with locked dependencies (`npm ci` on a fresh checkout) and the project Playwright browser installed. Run from the repository root.

1. Run `npm run lint`, `npm run format:check` and focused `npm run test:unit -- receipt ReceivePage` using the new test filenames. Verify the [save outcomes](data-model.md), minimum 0.001, earlier/equal expiry, missing default and preserved manual clearing. Check that 3 кг plus 10 кг gives 13 кг and rejected writes leave reads unchanged.
2. Run `npm run build` and `npx playwright test tests/e2e/receiving.spec.js --project=dev`. Use isolated sign-ins for Employee and Owner at desktop and mobile sizes. Check signed-out redirect, select flour, enter a sufficient delivery and submit twice while pending. Expect one POST, one confirmed batch and movement, matching Stock balance and removal from Today’s low list with updated count.
3. For interactive inspection run `VITE_USE_MOCKS=true VITE_MOCK_ROLE=employee npm run dev` and open `/receive`. Compare temporary Playwright screenshots outside tracked files with [m05](../../docs/design/screens/m05_nadkhodzhennia%201.png) and the [design system](../../docs/design/index.md). Check keyboard navigation, readable errors and no horizontal overflow. Stop the dev server before regression.
4. Run `npm run verify` at completion. Require all checks including existing visuals to pass unchanged. Record actual evidence through Ralph. Live testing awaits backend agreement.
