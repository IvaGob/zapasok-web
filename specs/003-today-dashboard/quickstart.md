# Validate Today After Implementation

1. Install the repository’s pinned Node/npm toolchain and run `npm ci`. Start the dev server with `VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run dev`. Open `/` and check counts, the bell, usage, shift, and purchase destinations. Repeat with `VITE_MOCK_ROLE=employee` and verify purchasing is hidden and `/purchase` redirects to Today.
2. Run the focused Today Vitest and Playwright files identified in the task list using `npm run test:unit -- <test-file>` and `npm run test:e2e -- <test-file>`. Verify the main journey plus loading, empty, retry, and role restrictions through their relevant tests.
3. Capture temporary Playwright screenshots at the desktop and mobile reference sizes and inspect them against the [design exports](../../docs/design/index.md). Run `npm run verify` for completion.
