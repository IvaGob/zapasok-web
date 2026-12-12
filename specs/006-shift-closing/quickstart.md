# Validation after implementation

Use Node 24.15.0, npm 11.12.1, locked dependencies (`npm ci` on a fresh checkout) and the project Playwright browser. Run from the repository root using the planned test names.

1. Run `npm run lint`, `npm run format:check` and `npm run test:unit -- shift receipt ReceivePage`. Verify [draft rules and outcomes](data-model.md), including zero sends for invalid drafts, one pending save, indexed rejection after an omitted row, unchanged inventory on rejection and no replay after uncertainty.
2. Run `npm run build` and `npx playwright test tests/e2e/shift.spec.js --project=dev`. Use fresh authenticated contexts for Employee and Owner on mobile and desktop. Verify signed-out redirect and unchanged Owner-only visibility.
3. In an isolated two-batch fixture with 5 л and a low-stock threshold crossed at 3 л, use 1,5 and spoil 0,5. Expect one processed and one spoiled position, 3 л remaining, matching batch deductions and movement totals, and a new Today alert with updated count. Verify unrelated products remain unchanged.
4. For inspection run `VITE_USE_MOCKS=true VITE_MOCK_ROLE=employee npm run dev` and open /shift. Compare temporary screenshots outside tracked files with [m06](../../docs/design/screens/m06_zakryttia_zminy%201.png) and the desktop shell. Check keyboard access, touch targets, readable errors and no horizontal page scrolling. Stop the server.
5. Require `npm run verify` to pass including unchanged visual tests. Record actual results through Ralph. Live integration awaits backend agreement.
