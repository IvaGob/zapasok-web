
## T001 — 2026-12-11T19:17:55+00:00

Developer: Integrated Today API: strict wire validation + unchanged passthrough in src/api/todayEndpoints.js (credentialed GET /api/today, no CSRF, normal 401 invalidation, signal cancellation, no-store/problem+json gates); MSW handlers in src/api/mocks/todayHandlers.js with populated/empty fixtures, Employee purchase-field omission, 401/403 and recoverable 500 via serviceErrorFailures; wired through browser.js route registration and sessionFixture.js dynamic handler composition (main.jsx unchanged). Contract is provisional/maintainer-approved 2026-12-11, backend agreement pending — mock-first only, noted as information not a blocker.

Reviewer: T001 accepted: credentialed GET /api/today via existing protected client (no CSRF, normal 401 invalidation, signal cancellation incl. pre-aborted/in-flight), strict contract validation with unchanged passthrough preserving backend ordering/counts, and contract-aligned MSW handlers using the active mock session for populated/empty/401/403/recoverable-500 with Employee purchase-field omission. All contract fields covered; calculations remain server-side. Informational only: contract is provisional/maintainer-approved mock-first pending backend agreement, and registration flows through the unchanged main.jsx bootstrap via browser.js/sessionFixture.js rather than a main.jsx diff. No UI in this task, so accessibility is N/A; scope/security clean (dev-only mocks, no stored credentials, no unrelated or progress/task edits).

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/003-today-dashboard/runs/fba4549ead04404ca5f07ec7bb342b25/T001/attempt-1` (local logs)

- .sdd/logs/003-today-dashboard/runs/fba4549ead04404ca5f07ec7bb342b25/T001/attempt-1/test-unit.log
- .sdd/logs/003-today-dashboard/runs/fba4549ead04404ca5f07ec7bb342b25/T001/attempt-1/lint.log
- .sdd/logs/003-today-dashboard/runs/fba4549ead04404ca5f07ec7bb342b25/T001/attempt-1/format.log
- .sdd/logs/003-today-dashboard/runs/fba4549ead04404ca5f07ec7bb342b25/T001/attempt-1/build.log

## T002 — 2026-12-11T19:36:11+00:00

Developer: Repaired attempt-1 sole review blocker: corrected Ukrainian empty-state text from 'Сповщень немає — усе в порядку' to 'Сповіщень немає — усе в порядку' in src/pages/TodayPage.jsx:389 and both assertions in tests/component/TodayPage.test.jsx (lines 98, 106). Preserved all valid attempt-1 changes (TodayPage, AppRouter wiring, shell fixture). Focused vitest TodayPage.test.jsx 5/5 passed, ESLint clean (CSS ignored warning only), Prettier check passed, production build passed; no misspelling remains in src/ or tests/.

Reviewer: Attempt-2 repairs the sole attempt-1 blocker: correct Ukrainian 'Сповіщень немає — усе в порядку' at src/pages/TodayPage.jsx:389 and tests/component/TodayPage.test.jsx:98,106, with no misspelling remaining. Heading 'Сьогодні' remains rendered through loading (distinct role=status pending), ready/empty, access-denied (no retry), and error/retry states. Server mapping verified for all required TodaySummary counts and ExpiringBatchAlert/UseFirstAlert/LowStockAlert date, quantity, status, and forecast fields, including absent forecast as unavailable. Mobile groups stack in one column and desktop groups sit side by side in three columns at min-width 768px. Bell link with dynamic count focuses the labelled alerts region by keyboard. Protected index wired in AppRouter under RequireAuth/AppLayout with '/' placeholder excluded. Shell fixture renders real AuthProvider, RequireAuth, AppLayout and role navigation with historical placeholder; approved PNGs and exact pixel assertions in shell.spec.js unchanged (maxDiffPixels 0, threshold 0). Independent checks 01-04 and production build exit 0; 5/5 component tests and 2/2 visual shell tests pass. No T003 scope leakage; EMFILE watcher warnings in check-02 are informational noise.

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-2` (local logs)

- .sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-2/vitest.log
- .sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-2/eslint.log
- .sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-2/prettier.log
- .sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-2/build.log
- src/pages/TodayPage.jsx:389
- tests/component/TodayPage.test.jsx:98
- tests/component/TodayPage.test.jsx:106
- .sdd/logs/003-today-dashboard/runs/1763a92ecefd458292dba91a19483c54/T002/attempt-1/review.json

## T003 — 2026-12-11T19:46:29+00:00

Developer: Implemented T003 only. Owner-only purchase banner renders supplied suppliers/items counts with Ukrainian pluralization, urgentNotice line, and Відкрити список Link to /purchase; low-stock rows show nestedspan купити <recommendedOrderQuantity> only for Owner when present, preserving existing exact forecast text. Consumption chart renders all supplied points as CSS bars (heights relative to max of point/average, last 7 emphasized), accessible listitem labels with unpadded date and formatted quantity (e.g. 28.11: 1,5 кг), zero-padded visible date labels, supplied average subtitle and dashed average line/label; no client-side average/order calculation. Desktop Закрити зміну Link to /shift is CSS-hidden below 768px so existing mobile BottomNav shift navigation remains primary. Employees see chart/shift but no banner, urgency, purchase link, or recommended quantities; existing RequireOwner returns direct /purchase access to Today (verified by test). Used react-router Link (outside Router it throws) and wrapped existing TodayPage.test.jsx renderToday in MemoryRouter with assertions unchanged. Focused verification: vitest TodayActions+TodayPage 11 passed (rerun after Prettier also 11 passed), ESLint JS/JSX --max-warnings 0 passed, Prettier check passed. Full verify/build/e2e/visual left to Ralph; no servers started, no tasks/progress/commits/docs/baselines edited.

Reviewer: Reviewed tracked diff and untracked TodayActions test against T003 acceptance and spec FR-004/SC-002. PurchaseBanner is Owner-gated with supplied supplier/item counts, urgency fields, and /purchase link; low-stock recommended quantity is gated by isOwner; chart renders all supplied points as CSS bars with accessible listitem date/quantity labels and supplied average (no client-computed average/order); desktop-only Закрити зміну link to /shift leaves mobile BottomNav untouched; employee direct /purchase returns to Today via existing RequireOwner; owner without banner/chart omits both. Minor note: employee recommended-quantity test uses a payload stripped of that field, but the isOwner gate is directly inspectable in code. No blockers.

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/003-today-dashboard/runs/5fb672662e2e43aab48bc50e9cf43fb3/T003/attempt-1` (local logs)

- /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/003-today-dashboard/runs/5fb672662e2e43aab48bc50e9cf43fb3/T003/attempt-1/verification.log

## T004 — 2026-12-11T19:51:53+00:00

Developer: Added tests/e2e/today-dashboard.spec.js covering the signed-in Owner journey on the real / route via the MSW flow at desktop 1440x900 and mobile 390x844 (@dev-only). Both focused Playwright tests passed in one run, verifying the populated dashboard (heading, bell badge, summary cards, alert groups, purchase banner, chart, size-aware 'дані оновлено о 08:30' subtitle) and the 'Відкрити список' workflow link to /purchase. Captured viewport screenshots from that same run into ordinary Playwright test output and compared them with d01_sohodni 1.png / m02_sohodni 1.png: structure, layout, and design tokens match; differences are intentional mock-fixture data (use-first 1 vs 2, bell 5 vs 6, product names, banner 2 suppliers/5 items, flour chart avg 2 kg/day) plus noted shell details, mobile mid-word label wraps in summary cards, and red urgent banner text; observations recorded in the evidence directory. No baseline paths touched.

Reviewer: Read-only review confirms T004 acceptance: new @dev-only E2E signs in via MSW as Owner on the real / route at desktop 1440x900 and mobile 390x844, asserts populated dashboard content and the Відкрити список workflow link to /purchase (click verified), captures screenshots from the same run to ordinary Playwright output (sizes match the Figma exports, no baseline paths touched), and records a Figma comparison noting fixture-data differences, mobile mid-word card wraps, red urgent banner text, and shell differences as non-blocking observations for later baseline work.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/003-today-dashboard/runs/26f4b71d004e47f789b704efd5102466/T004/attempt-1` (local logs)

- tests/e2e/today-dashboard.spec.js — new @dev-only E2E: MSW Owner sign-in, populated Today dashboard assertions on /, desktop/mobile viewports, workflow link to /purchase, viewport screenshot + measurements attachments
- npx playwright test tests/e2e/today-dashboard.spec.js --project=dev → 2 passed (desktop 661ms, mobile 610ms), exit 0; test-results/.last-run.json status passed
- test-results/today-dashboard-signed-in--2864f-shboard-on-desktop-dev-only-dev/today-dashboard-desktop.png — 1440x900 capture from the passing run
- test-results/today-dashboard-signed-in--27dba-ashboard-on-mobile-dev-only-dev/today-dashboard-mobile.png — 390x844 capture from the passing run
- .sdd/logs/003-today-dashboard/runs/26f4b71d004e47f789b704efd5102466/T004/attempt-1/observations.md — Figma comparison notes; .sdd/logs/003-today-dashboard/runs/26f4b71d004e47f789b704efd5102466/T004/attempt-1/today-dashboard-desktop.png and today-dashboard-mobile.png — copies of the captures
- npx prettier --write and npx eslint on tests/e2e/today-dashboard.spec.js — clean; git status shows only the new spec file

## T005 — 2026-12-11T21:21:44+00:00

Developer: Ready for Ralph’s independent verification and review. Confirmed the external Playwright pass and reviewed prior functional and responsive evidence. Preserved all changes and 14 approved baseline PNGs. Full npm run verify remains Ralph’s responsibility.

Reviewer: The full regression chain passed. All 14 approved PNGs remain unchanged. Earlier functional and responsive evidence supports acceptance. The approved 0.01% tolerance applies only to forgot-password-mobile.png. File-watcher warnings were non-blocking. No review changes were made.

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/003-today-dashboard/runs/51ba37c0a73443109cc57f9629910fee/T005/attempt-3` (local logs)

- /tmp/tmp.jR7Nwd7Y8s/test:visual/primary/test-results/.last-run.json — passed, no failed tests
- .sdd/logs/003-today-dashboard/runs/51ba37c0a73443109cc57f9629910fee/T005/attempt-2/implement.json
- .sdd/logs/003-today-dashboard/runs/51ba37c0a73443109cc57f9629910fee/T005/attempt-1/earlier-evidence-review.txt
- .sdd/logs/003-today-dashboard/runs/26f4b71d004e47f789b704efd5102466/T004/attempt-1/observations.md
- git diff HEAD -- tests/visual/baselines — zero bytes of differences across 14 tracked PNGs
- Inspected tests/visual/auth.spec.js and tests/visual/authPixels.js — approved 0.01% allowance applies only to forgot-password-mobile.png.

Human decision: {"identity": {"feature": "003-today-dashboard", "task": "T005", "head": "3bd39f00f50bee9779f628b899dd179c6a512cc5", "branch": "refs/heads/003-today-dashboard", "common": "/home/gobo/Документи/Projects/zapasok-web/.git", "git_dir": "/home/gobo/Документи/Projects/zapasok-web/.git", "worktree": "/home/gobo/Документи/Projects/zapasok-web", "revision": "87b23237e69a1dc18338c8fcff0d08f2732606bc5f51bf25784bbd7a663246b6"}, "scope": {"mode": "blocked-implementation", "id": "51ba37c0a73443109cc57f9629910fee", "attempt": 2}, "kind": "feedback", "reason": "Verification only. The maintainer-approved 0.01% auth fix is implemented and the live targeted Playwright test passed externally (1 passed, 5.2s, /tmp/tmp.jR7Nwd7Y8s/test:visual/primary/test-results/.last-run.json). Preserve all changes byte-for-byte. Confirm evidence and report readiness for independent checks. No further implementation or repeat of successful tests needed. Ralph must run full npm run verify and review. No baseline adoption.", "recorded_at": "2026-12-11T21:19:32+00:00", "status": "changes-requested"}
