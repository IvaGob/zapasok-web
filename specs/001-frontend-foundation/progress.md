
## T001 — 2026-11-29T17:11:23+00:00

Developer: Bootstrapped the Vite JavaScript/JSX entry with an empty React mount. The clean install resolved the approved React and Vite pins without bypass flags. Development and built preview served the entry and its JavaScript without a backend. Both owned servers were stopped.

Reviewer: The read-only review found that T001 meets its acceptance criteria. The approved pins match the manifest and lockfile, the entry renders an empty mount, and the recorded checks show successful backend-free startup in development and built preview.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T001-20261129-190917-551580/attempt-1` (local logs)

- Evidence directory is /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T001-20261129-190917-551580/attempt-1.
- lockfile.log records `npm install --package-lock-only` exiting 0.
- install-build.log records `node --version && npm --version && npm ci && npm ls --depth=0 && npm run build` exiting 0 with Node 24.15.0, npm 11.12.1, React and React DOM 19.3.1, Vite 8.4.0, and the React plugin 6.3.0.
- dev-smoke.log records `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` and the bounded curl checks. The HTML contained an empty mount. Both /@vite/client and /src/main.jsx returned JavaScript and passed `node --input-type=module --check`.
- preview-smoke.log records `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` and the bounded curl checks. The HTML contained an empty mount. /assets/index-BW1mNQ5U.js returned JavaScript and passed `node --input-type=module --check`.
- `git diff --check` exited 0. Lint and formatting are pending T002, unit and component tests T003, the browser runner T025, application screenshots T022, visual regression T019, and combined verification T024. No Playwright artifacts existed to preserve. T001 requires no negative probes or UI measurements.

## T002 — 2026-11-29T18:39:28+00:00

Developer: Configured zero-warning ESLint and Prettier check mode for foundation code. Both stdin probes failed as expected, then lint, formatting, and the production build passed on the real tree. Unit, browser, visual, and combined gates are pending T003, T025, T019, and T024 respectively. No browser artifacts were present to preserve.

Reviewer: T002 meets FR-011 and the approved command contract. ESLint passed with zero warnings, Prettier passed in check mode, and both deliberately invalid stdin probes exited 1. The controller log confirms the production build succeeded.

Independent checks: 5 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T002-20261129-203730-411361/attempt-1` (local logs)

- `npm install --save-dev --save-exact eslint@10.16.0 @eslint/js@10.0.1 eslint-plugin-react-hooks@7.1.1 prettier@3.10.1` exited 0. [.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-install.log](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-install.log)
- `npm ci && npm ls --depth=0` exited 0 and confirmed the approved direct pins. [Lockfile verification log](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-lockfile.log)
- `printf 'const unused = 1;\n' | npm exec -- eslint --stdin --stdin-filename src/probe.js --max-warnings 0` exited 1 with `no-unused-vars`, as expected. [ESLint negative probe log](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-eslint-negative.log)
- `printf 'const value={a:1}\n' | npm exec -- prettier --check --stdin-filepath src/probe.js` exited 1, as expected. [Prettier negative probe log](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-prettier-negative.log)
- `npm run lint && npm run format:check && npm run build` exited 0. ESLint reported zero warnings, Prettier accepted every matched file, and Vite built the production assets. [Positive verification log](/home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T002-20261129-203730-411361/attempt-1/t002-positive.log)
- `git diff --check` exited 0.

## T003 — 2026-11-29T18:41:16+00:00

Developer: Configured separate Node and jsdom Vitest projects under the one-shot npm run test:unit command. The React Testing Library smoke test verifies a visible heading rendered by a test-owned component. No browser artifacts were present to archive. Browser and visual gates are pending their setup tasks.

Reviewer: T003 meets its acceptance criteria. The read-only review used the supplied controller and developer logs for execution evidence.

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T003-20261129-203929-672208/attempt-1` (local logs)

- `npm install --no-audit --no-fund --save-dev --save-exact vitest@5.1.2 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 jsdom@31.0.1` exited 0. `.sdd/logs/T003-20261129-203929-672208/attempt-1/t003-install.log`
- `npm ci --no-audit --no-fund && npm ls --depth=0` exited 0 and confirmed the pinned versions. `.sdd/logs/T003-20261129-203929-672208/attempt-1/t003-lockfile.log`
- `npm run test:unit && npm run lint && npm run format:check && npm run build` exited 0. One jsdom test passed, lint reported zero warnings, formatting passed, and the build succeeded. `.sdd/logs/T003-20261129-203929-672208/attempt-1/t003-positive.log`
- `npm run test:unit -- --reporter=verbose` exited 0 with both the temporary Node probe and the jsdom smoke test passing. The probe verified that `document` was undefined and was removed afterward. `.sdd/logs/T003-20261129-203929-672208/attempt-1/t003-mixed.log`
- `npm run test:unit -- tests/unit/nonexistent-t003.test.js` exited 1 with `No test files found`, as expected. `.sdd/logs/T003-20261129-203929-672208/attempt-1/t003-missing.log`
- `git diff --check` exited 0. The final status listed only the four T003 files.

## T025 — 2026-11-29T18:54:59+00:00

Developer: Both Chromium smoke checks passed. The development check exercised the Vite fixture, and the standalone preview check rebuilt and served the production entry. Both loopback ports refused connections after successful runs and after a forced browser launch failure. The production build excluded the test fixture.

Reviewer: The implementation meets T025 acceptance. This read-only review inspected the working tree and supplied verification artifacts without rerunning commands that write files.

Independent checks: 7 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T025-20261129-205208-236237/attempt-1` (local logs)

- `npm ci` and `npm ls @playwright/test --depth=0` exited 0 and confirmed Playwright 1.65.1. Install log: `.sdd/logs/T025-20261129-205208-236237/attempt-1/locked-install.log`.
- `npm exec -- playwright install-deps chromium --dry-run` exited 0 and confirmed all required system libraries were already installed on Ubuntu 26.04 x64. `npm exec -- playwright install chromium` exited 0 and installed Chromium 159.0.8154.6. Logs: `.sdd/logs/T025-20261129-205208-236237/attempt-1/chromium-deps.log` and `chromium-install.log` in the same directory.
- `npm run build && npm run test:e2e -- tests/e2e/runner.spec.js` exited 0 with two passed tests and zero skips. The fixture was absent from `dist`, and ports 5173 and 4173 refused connections afterward. Log and archived artifacts: `.sdd/logs/T025-20261129-205208-236237/attempt-1/functional.log` and `functional/` in the same directory.
- `npm exec -- playwright test --project=preview tests/e2e/runner.spec.js` exited 0 with one passed test. The `dist/index.html` modification timestamp advanced, confirming a fresh build. Log and archived artifacts: `.sdd/logs/T025-20261129-205208-236237/attempt-1/preview-only.log` and `preview-only/` in the same directory.
- `npm run test:e2e -- tests/e2e/runner.spec.js` with `PLAYWRIGHT_BROWSERS_PATH` set to an empty temporary directory exited 1 as expected. Both tests reported a missing Chromium executable, and both ports refused connections afterward. Log and archived artifacts: `.sdd/logs/T025-20261129-205208-236237/attempt-1/browser-failure.log` and `browser-failure/` in the same directory.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0. One unit-suite test passed. Log: `.sdd/logs/T025-20261129-205208-236237/attempt-1/quality-gates.log`.
- Existing browser evidence was preserved at `.sdd/logs/T025-20261129-205208-236237/attempt-1/before-verification/`. Both functional screenshots are in `.sdd/logs/T025-20261129-205208-236237/attempt-1/functional/playwright-report/data/`.

## T022 — 2026-11-29T18:57:23+00:00

Developer: Dev and built preview rendered the first backend-free Ukrainian React shell. The shell uses browser-default styling for this bootstrap step. Shared design tokens and Inter are scheduled for T004.

Reviewer: The backend-free React shell meets T022 acceptance in dev and built preview. The read-only review inspected the implementation, controller logs, and screenshots. Shared design tokens and Inter are scheduled for T004.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T022-20261129-205501-429088/attempt-1` (local logs)

- The exact command `npm run test:unit -- tests/component/App.test.jsx && npm run build && npm run test:e2e -- tests/e2e/bootstrap.spec.js` exited 0. One component test and all four Chromium cases passed, and the production build succeeded.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with two tests passed. The initial lint failure from an undefined logging global was corrected.
- `npm run test:e2e` exited 0 with all six configured browser tests passed. Both loopback ports refused connections afterward. The final browser runs used `CHOKIDAR_USEPOLLING=true` after the initial run reported file-watcher limits.
- Both Ukrainian text elements measured 21:1 contrast in dev and preview at 1440 × 900 and 390 × 844. Each case found zero interactive targets, so the 44 × 44 CSS px measurement did not apply.
- All four named desktop and mobile PNGs are under `.sdd/logs/T022-20261129-205501-429088/attempt-1/targeted-final/test-results/`. The matching HTML report and JSON measurement attachments are under `targeted-final/playwright-report/`.
- The same evidence directory retains the prior artifacts in `before-bootstrap.0ql6xG/` and `bootstrap.7nf6zU/`, the full-suite artifacts in `e2e-full/`, and the final command logs in `targeted-final.log`, `quality-gates-final.log`, and `e2e-full.log`. T022 specifies no negative probe.

## T004 — 2026-11-29T18:59:49+00:00

Developer: Added Figma-derived design tokens and responsive base styles for the Ukrainian bootstrap shell. Chromium confirmed that locally bundled Inter rendered both text elements, with every font request served from the application origin. Both elements measured 15.72:1 contrast at desktop and mobile sizes. The shell had zero interactive targets, so the 44 × 44 CSS px check had no controls to measure. The shell uses the 768 px breakpoint documented in research.md. No accessibility conflict was found in the rendered shell.

Reviewer: T004 meets acceptance for the bootstrap shell. The shared tokens match the approved visual system, and Chromium evidence confirms that locally bundled Inter rendered the Ukrainian text in development and production preview. The review was read-only and used the archived validation runs.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T004-20261129-205724-673312/attempt-1` (local logs)

- `npm install --no-audit --no-fund --save-exact @fontsource-variable/inter@5.3.0` exited 0.
- The initial verification stopped at lint because the Playwright test needed an explicit `node:url` import. The corrected chain `npm run test:unit && npm run lint && npm run format:check && npm run build && npm run test:e2e -- tests/e2e/bootstrap.spec.js` exited 0 with 2 unit tests and 4 browser tests passed. The log is `.sdd/logs/T004-20261129-205724-673312/attempt-1/targeted-retry.log`.
- `npm run test:e2e` exited 0 with all 6 browser tests passed. Both browser runs used `CHOKIDAR_USEPOLLING=true`. Ports 5173 and 4173 refused connections after the full run. `git diff --check` exited 0. T004 specified no expected-negative probe.
- [Desktop screenshot](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T004-20261129-205724-673312/attempt-1/bootstrap/test-results/bootstrap-renders-the-Ukrainian-shell-at-desktop-size-preview/desktop.png>) and [mobile screenshot](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T004-20261129-205724-673312/attempt-1/bootstrap/test-results/bootstrap-renders-the-Ukrainian-shell-at-mobile-size-preview/mobile.png>) from the production preview.
- Dev and preview screenshots, measurement JSON, and Playwright reports are archived under `.sdd/logs/T004-20261129-205724-673312/attempt-1/bootstrap/`. The same evidence directory holds the full-suite artifacts in `full-e2e/` and pre-run copies in `before-targeted.muizJ4/` and `before-targeted-retry.ewNcJk/`.

## T005 — 2026-11-29T19:02:01+00:00

Developer: Implemented the public shell with a semantic main landmark and a reusable Ukrainian route placeholder. The layout accepts children so it can host a router outlet in the next phase. The placeholder uses the shared design tokens because it has no dedicated Figma screen. No human approval is required for T005.

Reviewer: T005 meets its acceptance criteria. The public shell renders a visible Ukrainian heading inside a semantic main landmark, uses responsive gutters, and accepts children so it can host the router outlet in the next phase. The review was read-only and relied on archived test runs.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T005-20261129-210007-425873/attempt-1` (local logs)

- `npm run test:unit -- tests/component/App.test.jsx && npm run build` exited 0 with 2 component tests passed. Log at `.sdd/logs/T005-20261129-210007-425873/attempt-1/component-build.log`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with 3 tests passed and zero lint warnings. Log at `.sdd/logs/T005-20261129-210007-425873/attempt-1/quality-gates.log`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e -- tests/e2e/bootstrap.spec.js` exited 0 with 4 tests passed. The `bootstrap.nuZTaV/` archive contains `test-results/` and `playwright-report/` with desktop and mobile screenshots and measurement attachments for development and production preview.
- Chromium measured 40 px gutters at 1440 × 900 and 20 px at 390 × 844. Both text elements measured 15.72:1 against the 4.5:1 minimum at both widths in development and preview. The 44 × 44 CSS px check was inapplicable because the shell contains zero interactive targets.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e` exited 0 with all 6 tests passed. The full-suite artifacts are in `e2e-full.dR43EX/` and the log is `e2e-full.log` in the supplied evidence directory. Prior artifacts were preserved in `before-bootstrap.VthWlX/`. Loopback ports 5173 and 4173 refused connections after the run.
- T005 specifies no expected-negative probe. Visual regression comparison and the combined verification command are pending T019 and T024 respectively.

## T006 — 2026-11-29T19:07:31+00:00

Developer: Restored the approved mobile «Прийом» treatment. The white plus stays on a green pill before and after keyboard activation. Both navigation views continue to render the same supplied items.

Reviewer: The authenticated layout meets T006 acceptance criteria. Both navigation views render the supplied items, the layout exposes a nested outlet and an AlertsBell slot, and the mobile «Прийом» action now matches the approved reference.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T006-20261129-210202-863625/attempt-2` (local logs)

- `npm run test:unit -- tests/component/AppLayout.test.jsx && npm run build` passed. `npm ls react-router --depth=0` confirmed 8.5.3. The fixture HTML and navigation marker were absent from `dist`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e -- tests/e2e/layout.spec.js` passed both viewport cases, including visibility, Tab focus, Enter activation, and the mobile «Прийом» colors in both route states.
- At 1440 × 900, navigation targets measured 215 × 44 CSS px and minimum measured text contrast was 6.32:1. At 390 × 844, targets measured at least 73.19 × 61.25 CSS px and minimum measured text contrast was 5.56:1.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` passed with four unit and component tests. `CHOKIDAR_USEPOLLING=true npm run test:e2e` passed all eight browser tests. Both Playwright server ports were closed afterward.
- [Desktop screenshot](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T006-20261129-210202-863625/attempt-2/layout/test-results/layout-shows-keyboard-acce-841d3-igation-on-desktop-dev-only-dev/desktop.png>) and [mobile screenshot](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T006-20261129-210202-863625/attempt-2/layout/test-results/layout-shows-keyboard-acce-5a26f-vigation-on-mobile-dev-only-dev/mobile.png>).
- The [attempt evidence directory](</home/gobo/Документи/Projects/zapasok-web/.sdd/logs/T006-20261129-210202-863625/attempt-2>) contains command logs and archived `test-results` and `playwright-report` directories in `before-layout.3jXScv`, `layout`, and `e2e-full`.

## T007 — 2026-11-29T19:09:31+00:00

Developer: Implemented in-memory session state. The provider defaults to anonymous, accepts Employee or Owner through an explicit initialRole prop, rejects invalid roles, and clears the session on invalidation. Tests cover both roles, invalid inputs, remounting, and absence of Web Storage writes. App and route guard integration is scheduled for T008.

Reviewer: T007 meets the session-state acceptance criteria. AuthProvider starts anonymous, accepts only Employee or Owner as a test-provided initial role, and returns to anonymous on invalidation. Session state stays in React memory.

Independent checks: 5 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T007-20261129-210732-913719/attempt-1` (local logs)

- `npm run test:unit -- tests/component/AuthProvider.test.jsx && npm run build` exited 0. All 8 focused cases passed, including invalid-role rejection. Log at `.sdd/logs/T007-20261129-210732-913719/attempt-1/task-verification.log`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0. All 12 unit and component tests passed. Log at `.sdd/logs/T007-20261129-210732-913719/attempt-1/quality-gates.log`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e` exited 0 with all 8 browser tests passing. The existing layout checks measured minimum navigation contrast of 6.32:1 on desktop and 5.56:1 on mobile, with minimum targets of 215 × 44 and 73.19 × 61.25 CSS px, respectively. Log at `.sdd/logs/T007-20261129-210732-913719/attempt-1/e2e.log`.
- Prior browser artifacts are archived under `.sdd/logs/T007-20261129-210732-913719/attempt-1/before-e2e.yxhh7M/`. This run's screenshots and report are under `.sdd/logs/T007-20261129-210732-913719/attempt-1/e2e.55yEXA/`. Both archives contain `test-results/` and `playwright-report/`.
- `git status --short` showed only the T007 source and test paths. Post-run `curl` probes returned the expected exit 7 on both ports 5173 and 4173. Log at `.sdd/logs/T007-20261129-210732-913719/attempt-1/scope-and-cleanup.log`.

## T008 — 2026-11-29T19:19:00+00:00

Developer: Repaired the «Вхід» heading in the guarded route tree. It now uses the shared 17 px bold section typography and a 16 px top margin derived from the 4 px spacing grid. Browser assertions confirmed all three values at desktop and mobile widths.

Reviewer: T008 meets its acceptance criteria. All 13 routes use the approved layouts and guards. Public routes remain available in every session state, and the reset query stays in the URL without being rendered or logged by the app.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T008-20261129-211321-590881/attempt-2` (local logs)

- `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run build && npm run test:e2e -- tests/e2e/routing-shell.spec.js` exited 0 with 9 component tests and 3 browser tests passing. Browser runs used `CHOKIDAR_USEPOLLING=true`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with 21 tests passing. `npm run test:e2e` exited 0 with 11 tests passing.
- Reviewed all six desktop and mobile captures. The login heading measured 15.72:1 contrast at both widths. The lowest measured contrast was 5.56:1. The Home link measured 215 × 44 CSS px on desktop and 382 × 60 CSS px on mobile.
- Production preview ignored the Owner role query and redirected to `/login`. The `rg` fixture scan of `dist` returned the expected exit 1. After Playwright finished, `curl` returned the expected exit 7 on both server ports.
- Logs and screenshot review are under `.sdd/logs/T008-20261129-211321-590881/attempt-2/`. The `before-targeted/`, `targeted/`, `before-full-e2e/`, and `full-e2e/` directories preserve the browser artifacts. `capture-review.png` shows the six targeted captures.

## T026 — 2026-11-29T19:53:47+00:00

Developer: Fixed the 320 CSS px Owner bottom bar so all five labels, including the active «Закупівля», fit on one line. The regression test checks the rendered text itself for wrapping and overflow. Role visibility and keyboard navigation passed.

Reviewer: T026 meets its acceptance criteria. Both navigation views use the same role-filtered route metadata. Employees have four mobile items and no Owner links. Owners have five mobile items in one row, an accessible header menu for Products and Suppliers, and both links grouped under «Адмінка» on desktop. The existing route guards are intact.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T026-20261129-214653-944760/attempt-2` (local logs)

- `CHOKIDAR_USEPOLLING=true npm run test:e2e -- tests/e2e/routing-shell.spec.js -g 'mobile size'` exited 1 before the CSS repair. The new assertion measured two lines for «Закупівля». The failure screenshot and report are archived in `.sdd/logs/T026-20261129-214653-944760/attempt-2/negative-wrap/`.
- `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run test:e2e -- tests/e2e/routing-shell.spec.js && npm run build` exited 0 with polling enabled. All 39 route and session cases and all 3 targeted browser tests passed. The log is in `attempt-2/targeted-final.log`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with 51 tests passing. `CHOKIDAR_USEPOLLING=true npm run test:e2e` exited 0 with 11 tests passing. The logs are in `attempt-2/quality-gates-final.log` and `attempt-2/full-e2e-final.log`.
- Desktop and mobile screenshots, including `mobile-owner-320.png`, and measurement attachments are archived in `attempt-2/targeted-final/test-results/` and `attempt-2/targeted-final/playwright-report/`. At 320 CSS px, the smallest bottom link measured 57 × 61.25 CSS px. Minimum measured text contrast was 5.56:1, and active «Закупівля» measured 7.49:1.
- `attempt-2/architecture.md` records component ownership and the deferred client, useApi, and endpoint boundaries. The `rg` probes found no direct layout or page requests and no routing fixture in the production build, each returning the expected exit 1. Both server-port probes returned the expected curl exit 7 after Playwright cleanup. Results are in `attempt-2/scope-and-cleanup.log`.

Human decision: {"head": "efdbe3d67a60c79974748e6eadb99bb2581a51a4", "kind": "feedback", "reason": "Preserve the original Figma navigation design.\nOn desktop, group Products and Suppliers under the\nOwner-only Адмінка section.\nOn mobile, preserve exactly five bottom navigation items\nin one row for the Owner and four for the Employee.\nProvide a separate accessible Owner-only administration\nmenu in the header for Products and Suppliers.\nThis mobile administration menu is an approved design extension.\nPreserve all existing routes and authorization guards.\nUpdate relevant tests and verify accessibility,\nresponsive layout and role-based visibility.\nDo not modify original Figma references.", "recorded_at": "2026-11-29T19:46:53+00:00"}

## T009 — 2026-11-29T19:56:26+00:00

Developer: Unknown URLs render a Ukrainian 404 for visitors, Employees, and Owners without redirecting. The wildcard sits outside both guards, and the documented route count is 13. With no dedicated Figma screen, the view uses the existing public layout, responsive title, and muted helper text.

Reviewer: The Ukrainian 404 renders at the original URL for anonymous visitors, Employees, and Owners. The wildcard is outside both guards, and the documented route count remains 13. The read-only review relied on archived test runs and Playwright captures.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T009-20261129-215411-145310/attempt-1` (local logs)

- Before implementation, `npm run test:unit -- tests/component/AppRouter.test.jsx` exited 1 as expected. All three new 404 cases failed, and the existing 39 route cases passed. Log: `.sdd/logs/T009-20261129-215411-145310/attempt-1/before-fallback.log`.
- `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run build` exited 0 with all 42 cases passing and a successful build.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e -- tests/e2e/bootstrap.spec.js` passed 8 tests. Reviewed 404 captures at 1440 × 900 and 390 × 844. In dev and preview, contrast measured 15.72:1 for the heading and 5.11:1 for the helper text. The 44 × 44 CSS px check was inapplicable because the view has no controls.
- `npm run lint`, `npm run format:check`, `npm run test:unit`, and `git diff --check` exited 0. All 54 unit and component tests passed. A Node assertion confirmed 13 unique documented routes with the wildcard excluded.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e` passed all 15 tests. Post-run `curl` probes on ports 5173 and 4173 both returned the expected exit 7.
- Logs and browser artifacts are in `.sdd/logs/T009-20261129-215411-145310/attempt-1/`. The `before-bootstrap.eQR2v9/` and `before-full-e2e.vS9ghF/` directories preserve pre-run artifacts. The `bootstrap/` and `full-e2e/` directories contain the corresponding `test-results/` and `playwright-report/` archives.

## T010 — 2026-11-29T19:59:02+00:00

Developer: Implemented the centralized credentialed Fetch client. It preserves caller options and non-CSRF headers, sets the CSRF header only when the configured rule matches and a token is available, and distinguishes HTTP, transport, and decoding failures while preserving cancellation. Successful responses default to JSON decoding and can use a caller-supplied decoder. An empty response resolves to undefined. HTTP 401 retains its status for the routing integration in T011.

Reviewer: The centralized Fetch client and its tests satisfy T010. The client enforces credential inclusion and contract-driven CSRF handling, preserves HTTP status and cancellation, and supports caller-mapped field errors. This review made no changes and relied on the supplied logs for test and build execution.

Independent checks: 5 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T010-20261129-215630-531546/attempt-1` (local logs)

- `npm run test:unit -- tests/unit/client.test.js && npm run build` exited 0. All 16 focused tests passed and Vite built successfully. Log at `.sdd/logs/T010-20261129-215630-531546/attempt-1/task-verification-final.log`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0. All 70 unit and component tests passed. Log at `.sdd/logs/T010-20261129-215630-531546/attempt-1/quality-gates.log`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e` exited 0 with all 15 Chromium tests passing. Log at `.sdd/logs/T010-20261129-215630-531546/attempt-1/e2e.log`. The prior browser artifacts are archived under `before-e2e.BFkGis/` and the new screenshots, measurements, and HTML report under `e2e.XkpVw6/` in the same evidence directory.
- Post-run `curl --noproxy '*' --max-time 2 --silent --show-error` probes for `http://127.0.0.1:5173/` and `http://127.0.0.1:4173/` both returned the expected exit 7. `git status --short --untracked-files=all` showed only the two T010 files. Log at `.sdd/logs/T010-20261129-215630-531546/attempt-1/scope-and-cleanup.log`.

## T011 — 2026-11-29T20:03:20+00:00

Developer: Extended the component test to deliver a protected 401 before the redirect, a second protected 401 after login renders, and a public 401 from login. The test confirms that the session is cleared, navigation settles at /login, and login can still handle requests. This repair changed only the component test.

Reviewer: T011 meets the approved acceptance criteria. The Fetch client signals 401 responses through a callback. In protected routes, AuthProvider clears the session and the existing route guard redirects to login. Repeated public 401s leave the route usable, and a protected 403 reaches the caller with the session intact.

Independent checks: 5 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T011-20261129-215906-286914/attempt-2` (local logs)

- `npm run test:unit -- tests/component/UnauthorizedRouting.test.jsx tests/unit/client.test.js && npm run build` passed with 19 tests and a successful production build.
- `npm run lint`, `npm run format:check`, `npm run test:unit`, and `git diff --check` passed on the final revision. The full unit and component suite passed 73 tests. The first lint run flagged an unqualified `Response` reference, which the repair now accesses through `globalThis`. Log at .sdd/logs/T011-20261129-215906-286914/attempt-2/final-verification.log.
- `CI=1 npm run test:e2e` passed 15 Chromium tests before the test-only lint fix. Desktop and mobile measurements are recorded in .sdd/logs/T011-20261129-215906-286914/attempt-2/e2e.log.
- Copies of `test-results` and `playwright-report` are in .sdd/logs/T011-20261129-215906-286914/attempt-2/browser-before/ and .sdd/logs/T011-20261129-215906-286914/attempt-2/browser-after/.
- `curl --noproxy '*' --max-time 2 --silent --show-error` returned the expected exit code 7 on both loopback ports, 5173 and 4173, after Playwright cleanup. Log at .sdd/logs/T011-20261129-215906-286914/attempt-2/scope-and-cleanup.log.

## T012 — 2026-11-29T22:06:22+00:00

Developer: The network-failure test now verifies that the intended MSW handler runs exactly once and that the client reports a transport error. A temporary URL mismatch confirmed that an unhandled request fails the new assertion.

Reviewer: T012 meets its acceptance criteria. The seven tests exercise the shared Fetch client through MSW with synthetic method and path matches. Handler overrides reset after each test, and interception closes after the suite.

Independent checks: 5 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T012-20261130-000213-780486/attempt-2` (local logs)

- `npm run test:unit -- tests/unit/client.http.test.js && npm run build` exited 0. All 7 HTTP tests passed and the production build succeeded. Log at `.sdd/logs/T012-20261130-000213-780486/attempt-2/task-verification.log`.
- `npm run test:unit -- tests/unit/client.http.test.js -t 'distinguishes network failure'` exited 1 as expected with the temporary URL mismatch. The handler spy recorded zero calls. The matching URL was restored before final verification. Log at `.sdd/logs/T012-20261130-000213-780486/attempt-2/negative-handler-match.log`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with 80 tests passed. Log at `.sdd/logs/T012-20261130-000213-780486/attempt-2/quality-gates.log`.
- `CI=1 CHOKIDAR_USEPOLLING=true npm run test:e2e` exited 0 with 15 browser tests passed. Browser measurements are recorded in `.sdd/logs/T012-20261130-000213-780486/attempt-2/e2e.log`. Both `test-results` and `playwright-report` were archived under `browser-before/` and `browser-after/` in that attempt directory.
- `npm ls msw --depth=0` confirmed MSW 3.0.8. The production bundle scan exited 1 with no fixture or worker matches, the worker absence check exited 0, and post-run curl probes on ports 5173 and 4173 both returned the expected exit 7. Results at `.sdd/logs/T012-20261130-000213-780486/attempt-2/scope-and-cleanup.log`.

## T013 — 2026-11-29T22:09:26+00:00

Developer: Browser MSW starts only on the Vite development server with VITE_USE_MOCKS exactly equal to true. The app waits for startup and displays an error if startup fails. The browser fixture verified real service-worker interception through the shared API client without a backend. Both flagged builds excluded MSW, the bootstrap, the worker asset, and the fixture.

Reviewer: The implementation satisfies T013. The app starts MSW only during Vite development serve with VITE_USE_MOCKS exactly equal to true, waits for startup before rendering, and surfaces startup failures in a Ukrainian alert. The review was read-only and used the supplied execution logs.

Independent checks: 7 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T013-20261130-000626-512943/attempt-1` (local logs)

- `npm run test:unit -- tests/unit/mockBootstrap.test.js && env NODE_ENV=development VITE_USE_MOCKS=true npm run build -- --mode development && test ! -e dist/mockServiceWorker.js` exited 0 with 5 tests passing. Log in `.sdd/logs/T013-20261130-000626-512943/attempt-1/task-verification.log`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e -- tests/e2e/mock-mode.spec.js` initially exited 1 because the login test matched two headings. After selecting «Вхід», both tests passed. The initial failure screenshot and report are in `.sdd/logs/T013-20261130-000626-512943/attempt-1/targeted/`. The passing screenshot and report are in `.sdd/logs/T013-20261130-000626-512943/attempt-1/targeted-final/`.
- `CHOKIDAR_USEPOLLING=true npm run test:e2e` passed all 17 Chromium tests. Screenshots and the HTML report are in `.sdd/logs/T013-20261130-000626-512943/attempt-1/full-e2e/`. The adjacent `full-e2e.log` records viewport measurements, including a 57 × 61.25 CSS px minimum bottom-navigation target at 320 CSS px and minimum bottom-navigation text contrast of 5.56:1 at that width. Pre-run browser artifacts are archived in `before-targeted/`, `before-targeted-final/`, and `before-full-e2e/`.
- `npm run lint && npm run format:check && npm run test:unit && git diff --check` exited 0 with 85 tests passing. Log in `.sdd/logs/T013-20261130-000626-512943/attempt-1/quality-gates-final.log`.
- `VITE_USE_MOCKS=true npm run build && test ! -e dist/mockServiceWorker.js` exited 0. The `rg` build scan returned the expected exit 1 with zero matches. Vite chunk metadata returned zero mock or fixture module matches for both flagged build modes. Post-run `curl` probes returned the expected exit 7 on ports 5173 and 4173. Logs are in `.sdd/logs/T013-20261130-000626-512943/attempt-1/` under `scope-and-cleanup.log`, `build-modules-production.log`, and `build-modules-development.log`.

## T023 — 2026-11-29T22:14:40+00:00

Developer: The absent-flag server clears the inherited flag and disables Vite dotenv loading. Chromium verified zero worker registrations and no controller with the flag absent or explicitly false, and confirmed real service-worker interception with the flag exactly true.

Reviewer: The browser tests verify that the mock worker stays unregistered when VITE_USE_MOCKS is absent or false and intercepts a real shared-client request when the flag is exactly true. The read-only review relied on the supplied execution logs and did not rerun the suites.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T023-20261130-000931-144208/attempt-2` (local logs)

- CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e -- tests/e2e/mock-mode.spec.js exited 0 with 4 passing tests. The same command also passed with VITE_USE_MOCKS=true in both the parent environment and a temporary .env.local. Logs are final.log and targeted.log.
- With dotenv loading temporarily restored and .env.local setting the flag to true, the focused command with -g 'flag is absent' exited 1 as expected. Chromium detected one worker registration and an active controller. The repaired configuration was restored and the temporary dotenv file was removed. See negative.log.
- CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e exited 0 with 19 passing tests. At 320 CSS px, the smallest bottom-navigation link measured 57 × 61.25 CSS px and the minimum link contrast was 5.56:1. See full-e2e.log.
- npm run lint, npm run format:check, npm run test:unit, and git diff --check exited 0 after formatting was fixed. All 85 unit and component tests passed. See quality-gates-final.log.
- Both VITE_USE_MOCKS=true timeout 60s npm run build and env NODE_ENV=development VITE_USE_MOCKS=true timeout 60s npm run build -- --mode development exited 0. Fixture and worker searches returned the expected no-match exit 1 in both builds. The app source fixture search also exited 1. Post-run curl probes on ports 5173, 5174, 5175, and 4173 each returned the expected exit 7. See build-and-cleanup.log.
- Logs and browser artifacts are under .sdd/logs/T023-20261130-000931-144208/attempt-2/. The targeted/, negative/, full/, and final/ directories each contain test-results/ and playwright-report/. Pre-run copies are in the corresponding before-* directories.

## T014 — 2026-11-29T22:17:28+00:00

Developer: Implemented launch-scoped Anonymous, Employee, and Owner fixtures behind the existing development browser mock gate. Unrecognized values resolve to Anonymous. App.jsx already passes initialRole to AuthProvider, so the bootstrap uses that existing interface.

Reviewer: T014 satisfies FR-004 and FR-008. The existing browser mock gate controls launch-scoped roles, unrecognized values resolve to Anonymous, and the existing AuthProvider receives the role in memory.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T014-20261130-001444-928145/attempt-1` (local logs)

- `npm run test:unit -- tests/unit/sessionFixture.test.js && npm run build` passed. All 9 focused unit cases passed.
- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e -- tests/e2e/bootstrap.spec.js` passed all 12 cases. The flagged Owner opened `/purchase` with empty localStorage, sessionStorage, and cookies. An Owner setting redirected to `/login` when the mock flag was absent, explicitly false, or supplied to production preview. Desktop and mobile shell and 404 contrast ranged from 5.11:1 to 15.72:1.
- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e` passed all 23 cases. `npm run lint`, `npm run format:check`, `npm run test:unit` (94 cases), and `git diff --check` exited 0.
- `env NODE_ENV=development VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner timeout 60s npm run build -- --mode development` exited 0. `test ! -e dist/mockServiceWorker.js` exited 0 and the fixture and worker bundle search returned the expected no-match exit 1. Cleanup probes returned the expected connection-refused exit 7 on all five Playwright server ports.
- Logs and browser artifacts are under `.sdd/logs/T014-20261130-001444-928145/attempt-1/`. The `before-bootstrap/`, `bootstrap/`, `before-full/`, and `full/` directories each preserve `test-results/` and `playwright-report/`. The Owner screenshot is attached to the purchase-route case in `bootstrap/playwright-report/index.html`.

## T015 — 2026-11-29T22:21:26+00:00

Developer: Verified all 39 direct route and session combinations against the real application. Coverage also includes representative reloads, reset query preservation without disclosure, the Ukrainian 404 in all three states, role-sensitive desktop and mobile navigation, and empty credential storage. The Employee fixture uses a dedicated Playwright-owned loopback server on port 5177. MSW logged pass-through warnings on some reloads, and the tests passed.

Reviewer: T015 meets its acceptance criteria. The read-only review inspected the tracked diff, the untracked browser test, the approved requirements and contracts, and the archived controller evidence. Browser and build commands were assessed from the supplied logs.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T015-20261130-001732-867196/attempt-1` (local logs)

- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e -- tests/e2e/routes.spec.js` exited 0 with 50 passing tests. [Focused log](.sdd/logs/T015-20261130-001732-867196/attempt-1/targeted.log)
- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e` exited 0 with 73 passing tests. [Full log](.sdd/logs/T015-20261130-001732-867196/attempt-1/full.log)
- `npm run lint`, `npm run format:check`, `npm run test:unit`, `npm run build`, and `git diff --check` exited 0. All 94 unit and component tests passed. [Quality gates](.sdd/logs/T015-20261130-001732-867196/attempt-1/quality-gates.log) · [Build](.sdd/logs/T015-20261130-001732-867196/attempt-1/build.log)
- Both authenticated roles were captured at 1440 × 900 and 390 × 844. The focused report also includes the expanded Owner mobile menu. Existing checks measured a minimum bottom-navigation link size of 57 × 61.25 CSS px and minimum text contrast of 5.56:1 at 320 CSS px. [Focused report](.sdd/logs/T015-20261130-001732-867196/attempt-1/targeted/playwright-report/index.html) · [Measurements](.sdd/logs/T015-20261130-001732-867196/attempt-1/measurements.log)
- `test-results` and `playwright-report` were archived under `before-targeted/`, `targeted/`, `before-full/`, and `full/` in `.sdd/logs/T015-20261130-001732-867196/attempt-1/`.
- `curl --noproxy '*' --max-time 2` returned the expected connection-refused exit 7 on ports 5173–5177 and 4173 after Playwright exited. [Cleanup log](.sdd/logs/T015-20261130-001732-867196/attempt-1/scope-and-cleanup.log)

## T016 — 2026-11-29T22:26:06+00:00

Developer: Added production isolation checks for both flagged builds. Each build used a separate output directory and preview origin. Both excluded mock modules and the worker asset, registered zero service workers, stored no credentials, redirected /stock and /purchase to /login, and rendered the Ukrainian public and 404 views.

Reviewer: T016 meets the approved production isolation criteria. The read-only review covered the tracked diff, the untracked test, and the archived verification evidence. No files were modified during review.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T016-20261130-002130-800559/attempt-1` (local logs)

- Evidence root is `.sdd/logs/T016-20261130-002130-800559/attempt-1/`. Each browser run has separate before-and-after archives containing `test-results` and `playwright-report`.
- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e -- tests/e2e/production-isolation.spec.js` exited 0 with 4 passing tests. See `focused-clean.log` and `focused-clean.jYeLWG/playwright-report/index.html`. An initial run hit Vite’s preview lock and is archived under `targeted.ahqb4x`. The second preview now uses `--bypass-lock` with a strict port and server reuse disabled.
- The focused run built and previewed both outputs successfully. The owned commands were `env -u NODE_ENV VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build` and `env NODE_ENV=development VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build -- --mode development`. The archived maps under `builds/` show 53 source IDs in one JavaScript chunk per build. See `build-measurements.log`.
- The focused command exited 1 as expected with deliberate leaks injected. The normal build rejected the bundled role fixture and the development override rejected `nested/mockServiceWorker.js`. Both browser checks still passed. The probe changes were restored. See `negative.log` and `negative.uQFSj5/playwright-report/index.html`.
- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e` exited 0 with 77 passing tests. See `full.log` and `full.fS1UIw/playwright-report/index.html`. Post-run curl probes returned exit 7 on all seven owned ports. See `server-cleanup.log`.
- `npm run lint`, `npm run format:check`, `npm run test:unit`, `npm run build`, and `git diff --check` all exited 0. Unit and component tests passed 94 of 94. The ordinary build emitted no module report. See `quality-gates-final.log`.

## T017 — 2026-11-29T22:38:21+00:00

Developer: Regenerated and validated both authenticated Owner shell candidates on Ubuntu 26.04.1 LTS x86_64. The repeat capture produced byte-identical PNGs. The evidence is ready for the controller to record and for mandatory human review at T018.

Reviewer: Both authenticated Owner shell candidates meet T017’s capture and handoff criteria. The controller has the metadata and hashes for the progress log. T018 still requires human review and baseline adoption.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T017-20261130-003529-392307/attempt-1` (local logs)

- `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:visual:candidates` exited 0 on both runs with 2 passing captures each. Pillow decoded both PNGs, and `cmp` confirmed byte-identical repeats.
- `.visual-candidates/shell-desktop.png` is 1440 × 900, 25,493 bytes, SHA-256 `6ad577ff9920d21ba8e949cf512c41c47022a46d4d2d2b931537e6097c025f71`.
- `.visual-candidates/shell-mobile.png` is 390 × 844, 12,960 bytes, SHA-256 `152737cd3bf70b77b943b1cc0af306b74bece89c49238a4f755b7ef015497daa`.
- Both captures used headless Chromium 159.0.8154.6 (Playwright 1.65.1, revision 1255), Linux kernel 7.0.0-44-generic, Node 24.15.0 and npm 11.12.1. The shared helper captured the viewport at `http://127.0.0.1:5176/` with the Owner fixture, DPR 1, Ukrainian locale, UTC, light theme, reduced motion, a fixed clock of `2026-11-29T12:00:00.000Z`, and loaded local Cyrillic Inter.
- `npm run lint`, `npm run format:check`, `npm run test:unit`, `npm run build`, and `git diff --check` exited 0. Unit and component tests passed 94 of 94. `CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e` exited 0 with 77 passing tests and left both candidates byte-identical.
- `env -u PLAYWRIGHT_CAPTURE_CANDIDATES timeout 30s npm exec -- playwright test --project=visual-candidates --list` exited 1 as expected because the candidate project was unavailable without explicit opt-in. Baseline and snapshot paths were absent before and after verification. All seven owned ports returned connection refused after testing.
- Logs and browser archives are under `.sdd/logs/T017-20261130-003529-392307/attempt-1/`. The capture reports and outputs are in `candidates/` and `repeat-candidates/`, the functional results are in `e2e/`, and `handoff.log` records environment, hashes, baseline-path checks, and server cleanup. The controller owns the progress log. Visual comparison remains pending T019.

Human decision: {"head": "4f2e2bb71a71ec244d82fe2681cec2fd3085833f", "kind": "feedback", "reason": "Ubuntu 26.04.1 LTS x86_64 is now the approved\ncanonical visual testing environment.\nThe planning documentation has been updated by the human.\nPreserve all other visual testing requirements.\nRegenerate and validate the screenshot candidates in the\napproved environment and record their exact metadata and hashes.\nDo not approve or adopt visual baselines.\nT018 remains a mandatory human approval checkpoint.", "recorded_at": "2026-11-29T22:35:29+00:00"}

## T018 — Human Visual Baseline Approval

- Status: APPROVED
- Approved by: Human project maintainer
- Date: 2026-11-30T00:44:10+02:00
- Environment: Ubuntu 26.04.1 LTS x86_64
- Node.js: v24.15.0
- npm: 11.12.1
- Playwright: Version 1.65.1
- Desktop viewport: 1440x900
- Mobile viewport: 390x844
- Device pixel ratio: 1
- Locale: uk-UA
- Timezone: UTC
- Theme: Light
- Font: Bundled Inter
- Visual inspection: Approved
- Candidate adoption: Completed
- Candidate comparison: Passed

### Approved baseline SHA-256 hashes

6ad577ff9920d21ba8e949cf512c41c47022a46d4d2d2b931537e6097c025f71  tests/visual/baselines/shell-desktop.png
152737cd3bf70b77b943b1cc0af306b74bece89c49238a4f755b7ef015497daa  tests/visual/baselines/shell-mobile.png

The human maintainer reviewed and adopted both visual
baselines. Automated agents are not authorized to
replace these baselines without further human approval.

## T019 — 2026-11-29T22:48:42+00:00

Developer: Enabled the read-only visual gate using the shared shell capture helper and a zero-pixel-difference allowance. Both viewport captures were byte-identical to the human-approved baselines. Neither negative probe wrote to its baseline directory, and approved file hashes and timestamps stayed identical throughout verification.

Reviewer: The read-only visual gate meets T019 acceptance criteria. I inspected the tracked diff and untracked test, checked the current baseline hashes, and reviewed the saved execution evidence. I did not rerun commands that write artifacts.

Independent checks: 6 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T019-20261130-004512-841574/attempt-1` (local logs)

- `npm run test:visual` exited 0 on Ubuntu 26.04.1 LTS x86_64 with Node 24.15.0, npm 11.12.1, and Playwright 1.65.1. Desktop 1440 × 900 and mobile 390 × 844 both passed. [Positive report](.sdd/logs/T019-20261130-004512-841574/attempt-1/visual-positive/playwright-report/index.html)
- `npm exec -- playwright test --config playwright.visual-negative.config.js --update-snapshots=none` exited 1 against the empty directory and named both missing PNGs. The directory stayed empty. [Missing baseline report](.sdd/logs/T019-20261130-004512-841574/attempt-1/visual-empty/playwright-report/index.html)
- The same negative command exited 1 against disposable copies. The altered desktop image reported 1,292,005 differing pixels and produced a diff PNG. The mobile comparison passed. Both copies were unchanged, and the temporary config was removed. [Mismatch report](.sdd/logs/T019-20261130-004512-841574/attempt-1/visual-mismatch/playwright-report/index.html) · [Integrity log](.sdd/logs/T019-20261130-004512-841574/attempt-1/integrity.log)
- `npm run test:e2e` exited 0 with 77 functional tests passing. Default Playwright discovery listed 79 functional and visual tests and excluded candidate capture. Explicit candidate discovery exited 1 without opt-in and listed two captures with opt-in. [Functional report](.sdd/logs/T019-20261130-004512-841574/attempt-1/functional/playwright-report/index.html) · [Project selection log](.sdd/logs/T019-20261130-004512-841574/attempt-1/project-selection.log)
- `npm run lint`, `npm run format:check`, `npm run test:unit`, `npm run build`, and `git diff --check` all exited 0. Unit and component tests passed 94 of 94. Each browser run's `test-results` and `playwright-report` were archived separately, and all seven Playwright server ports were clear afterward. [Quality gates](.sdd/logs/T019-20261130-004512-841574/attempt-1/quality-gates.log) · [Server cleanup](.sdd/logs/T019-20261130-004512-841574/attempt-1/server-cleanup.txt)

## T024 — 2026-11-29T22:52:12+00:00

Developer: Added npm run verify. It runs lint, formatting, unit and component tests, build, functional E2E, and read-only visual comparison in the contracted order. It propagates the first nonzero exit code and excludes candidate capture.

Reviewer: `npm run verify` runs all six required gates in the contracted order, propagates the first nonzero exit code, and excludes candidate capture. The review used saved execution evidence and read-only repository checks.

Independent checks: 7 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T024-20261130-004846-525357/attempt-1` (local logs)

- CI=1 CHOKIDAR_USEPOLLING=true timeout 240s npm run verify exited 0. Lint, formatting, and build passed, along with 94 unit and component tests, 77 functional browser tests, and both visual comparisons. Log: .sdd/logs/T024-20261130-004846-525357/attempt-1/verify.log
- A PATH-injected npm shim made format:check exit 23. npm run verify returned 23 and the trace contained only lint and format:check. The script inspection confirmed exact gate order, read-only visual comparison, and candidate capture exclusion. See fail-fast.log and script-order.log in the evidence directory.
- CI=1 CHOKIDAR_USEPOLLING=true timeout 200s npm run test:e2e exited 0 with 77 passing tests. This separate run preserved functional screenshots because the combined command's visual stage replaces Playwright's default output. Browser archives containing test-results and playwright-report are under before-verify/, verify/, before-functional/, and functional/ in the evidence directory.
- At a 320 CSS px viewport, the smallest bottom-navigation links measured 57 × 61.25 CSS px and minimum text contrast was 5.56:1. See verify.log.
- git diff --check and the SHA-256 check of both approved baselines passed. All seven Playwright server ports returned connection refused after verification. See baseline-integrity.log and server-cleanup.log in the evidence directory.

## T020 — 2026-11-29T22:56:54+00:00

Developer: Added the contributor guide covering locked setup, Chromium, backend-free startup and role fixtures, every npm script, production preview and SPA hosting, and human approval of visual baselines.

Reviewer: The contributor guide meets T020 acceptance criteria. It covers locked setup, Chromium, backend-free startup and role fixtures, every npm script, production preview and SPA hosting, and human approval of visual baselines. The review was read-only and used saved execution logs for verification.

Independent checks: 9 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T020-20261130-005216-775653/attempt-1` (local logs)

- Evidence root: .sdd/logs/T020-20261130-005216-775653/attempt-1/
- setup.log: Node 24.15.0, npm 11.12.1, npm ci, npm ls --depth=0, and npm exec -- playwright install chromium all verified successfully.
- verify.log: npm ci && npm run verify exited 0. Lint, formatting, and build passed, along with 94 unit and component tests, 77 functional browser tests, and 2 visual comparisons. At 320 CSS px, the smallest measured navigation target was 57 × 61.25 CSS px and minimum text contrast was 5.56:1.
- smoke-final.log: Both bounded strict-port dev and preview checks passed. Curl retrieved the SPA entry, JavaScript assets, and three deep-link fallbacks. Earlier cleanup probes briefly saw connection reset during shutdown. After a one-second settling interval, both ports returned the expected curl exit 7.
- Browser artifacts are archived in before-verify/, functional/, and verify/, each containing test-results/ and playwright-report/. A temporary npm wrapper copied the functional artifacts before handing off to the visual stage.
- scope-and-cleanup.log: git diff --check and both approved baseline hashes passed. All seven Playwright ports returned the expected curl exit 7.

## T021 — 2026-11-29T23:01:42+00:00

Developer: The clean, locked install and all six verification gates passed in the reference environment. Evidence for SC-001–SC-005 is ready for the controller to record. The tracked working tree is clean.

Reviewer: The clean locked run passed all six gates in the documented reference environment. The saved evidence supports SC-001–SC-005. This review was read-only and relied on archived runs. The controller owns recording the evidence in the progress log before marking the task complete.

Independent checks: 9 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/T021-20261130-005658-696107/attempt-1` (local logs)

- `npm ci && npm run verify` exited 0. Lint, formatting, 94 unit and component tests, build, 77 functional browser tests, and 2 visual comparisons ran in order. Both Playwright reports recorded zero skipped tests.
- `npm run verify` propagated the injected formatting exit code 23. Only lint and formatting appeared in the trace.
- `npm exec -- playwright test --config playwright.visual-negative.config.js --update-snapshots=none` exited 1 for both the missing and mismatched disposable baselines. The first probe used an incorrect path token. Both corrected probes produced the expected diagnostics, and approved baseline hashes and timestamps stayed unchanged.
- All 39 route and session combinations passed. Both screenshot attachments matched the T018 human-approved hashes. Keyboard checks passed, and minimum measured text contrast was 5.56:1.
- The HTTP checks and both flagged production isolation builds passed. The previews registered zero mock workers and stored zero credentials. Dev and preview smoke checks passed, and all seven loopback ports refused connections after cleanup.
- Evidence is under `.sdd/logs/T021-20261130-005658-696107/attempt-1/validation.z31QXM/`. `controller-evidence.md` maps the results to SC-001–SC-005. Browser archives are in `before-verify/`, `functional/`, `after-verify/`, and the per-probe `visual-*` directories.
