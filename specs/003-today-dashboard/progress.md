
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
