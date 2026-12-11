
## T001 — 2026-12-11T21:56:24+00:00

Developer: T001 implemented: protected GET /api/products and /api/products/{id} in stockEndpoints.js using AuthProvider protected request (401 invalidates session, caller signal passed through, no CSRF proof), strict wire decoders for ProductListRs/ProductSummaryRs/ProductDetailRs and nested supplier/batch/movement types per data-model.md, server-side filtering preserved (search trimmed case-insensitive, category incl. omitted 'Усі', global counts retained). Session-aware MSW handlers in stockHandlers.js (401 SESSION_REQUIRED without session, 403 forbidden mode, forced 500, 400 invalid category/malformed id, contract 404 with code BAD_REQUEST decoding to code undefined) registered via browser.js (query strings preserved, dev-only gate untouched) and sessionFixture.js. 117 focused tests pass covering populated/empty fixtures, product 42 detail, invalid params, malformed/mismatched data, cancellation, and 401/403/404/500. Informational: mock-first per maintainer approval; backend agreement required only before live integration; no tasks/progress/baselines/Git state modified, no commits made, full project verification left to Ralph.

Reviewer: Independent read-only review supports acceptance: protected GET /api/products and /api/products/{id} use the central credentialed client with caller-signal passthrough and normal 401 invalidation, strict wire decoders cover all listed ProductListRs/ProductSummaryRs/ProductDetailRs/supplier/batch/movement fields, MSW-only matching preserves server-side counts/order/calculations, query strings and the dev-only mock gate are preserved, and no new dependencies or credential storage were introduced. Informational: mock-first work relies on recorded maintainer approval with backend agreement required only before live integration; the 404 BAD_REQUEST problem correctly decodes to code undefined via the shared status-matched mapper in authErrors.js; no UI is introduced by T001 so accessibility is not applicable.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/004-stock-management/runs/74d0e2dcb3da4ff68024dfe8d20b7095/T001/attempt-1` (local logs)

- npx vitest run tests/unit/stockEndpoints.test.js => 117 passed (117), exit 0; log: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/004-stock-management/runs/74d0e2dcb3da4ff68024dfe8d20b7095/T001/attempt-1/vitest.log
- npx vitest run tests/unit/stockEndpoints.test.js after Prettier => 117 passed (117), exit 0; log: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/004-stock-management/runs/74d0e2dcb3da4ff68024dfe8d20b7095/T001/attempt-1/vitest-after-prettier.log
- npx eslint --max-warnings 0 src/api/stockEndpoints.js src/api/mocks/stockHandlers.js src/api/mocks/browser.js src/api/mocks/sessionFixture.js tests/unit/stockEndpoints.test.js => exit 0 (twice, before/after Prettier); logs: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/004-stock-management/runs/74d0e2dcb3da4ff68024dfe8d20b7095/T001/attempt-1/eslint.log and eslint-after-prettier.log
- npx prettier --check (same 5 files) => 'All matched files use Prettier code style!' exit 0 after --write on the 3 new files; log: /home/gobo/Документи/Projects/zapasok-web/.sdd/logs/004-stock-management/runs/74d0e2dcb3da4ff68024dfe8d20b7095/T001/attempt-1/prettier-check-after.log
- git diff --check => exit 0; git status --short confirms only the 5 in-scope files changed (2 modified, 3 untracked); git diff reviewed: browser.js adds /api/products routes + query-string preservation, sessionFixture.js registers stock handlers

## T002 — 2026-12-11T22:07:16+00:00

Developer: T002 implemented: /stock now renders StockPage (counts subtitle from ProductListRs.totalCount/attentionCount, single responsive table with shown/total, mobile rows, five Ukrainian statuses, accessible product detail links, desktop «Надходження» link) reusing shell, guards and tokens; /stock/:id placeholder untouched. StockPage.test.jsx covers both roles, Ukrainian measures, all five statuses, zero/unavailable values, loading, empty inventory, 403 denial and retry (7 tests). One necessary adjacent change: UnauthorizedRouting.test.jsx probed requests via the mocked RoutePlaceholder at /stock; StockPage owns its requests and has no probe, so (per that file's documented T016/T019 precedent) the probe was migrated to the still-placeholder /receive route with an explanatory T002 comment — no assertions weakened. Baseline verified: with HEAD AppRouter the suite passes 9/9, confirming failures under T002 were solely the missing probe, not session-handling regressions. Full project verification left to Ralph per instructions.

Reviewer: T002 replaces the shared /stock placeholder with StockPage under the existing RequireAuth/AppLayout shell, reusing T001 protected endpoints and design tokens. Counts derive from ProductListRs.totalCount/attentionCount with shown=items.length ('Показано X з Y'); the single responsive table matches d02 columns on desktop and m03 linked rows (name, quantity+unit, days left, status pill, chevron) on mobile. All five statuses are named in Ukrainian (Норма/Мало/Спливає/Критично/Прострочено) with text labels, uk-UA decimals/dates and кг/л/шт units; zero renders as zero and null daysRemaining/nearestExpiryDate render as '—'. Product names are accessible links to /stock/{id}; the desktop-only primary «Надходження» link targets /receive. Loading (role=status), empty inventory (totalCount=0), 403 denial without data or retry, and generic failure with «Повторити» retry are all implemented and tested for both Owner and Employee roles. 401/AbortError are suppressed into session handling; no inventory writes, no new dependencies, no credential storage. Informational note: UnauthorizedRouting.test.jsx migrates its RequestProbe from /stock to the still-placeholder /receive route — a 1:1 substitution following that file's documented T016/T019 precedent, with route/heading expectations updated correspondingly and no assertions removed or relaxed; implementer baseline evidence (HEAD AppRouter passes 9/9) supports this reading. /stock/:id placeholder correctly untouched (T004 scope).

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/004-stock-management/runs/cc834108baa242d680559596039ce35b/T002/attempt-1` (local logs)

- npx vitest run tests/component/UnauthorizedRouting.test.jsx tests/component/StockPage.test.jsx tests/component/AppRouter.test.jsx → Test Files 3 passed (3), Tests 58 passed (58)
- Baseline check: HEAD AppRouter.jsx restored temporarily → UnauthorizedRouting 9 passed (9); T002 router restored and re-verified (grep StockPage src/routing/AppRouter.jsx lines 12, 93)
- npx eslint --max-warnings 0 src/pages/StockPage.jsx src/routing/AppRouter.jsx tests/component/StockPage.test.jsx tests/component/UnauthorizedRouting.test.jsx → exit 0 (ESLINT_OK)
- npx prettier --check on all 5 touched files → 'All matched files use Prettier code style!'
- npm run build → ✓ built in 298ms (vite, dist assets emitted)
- git status --porcelain → only M src/routing/AppRouter.jsx, M tests/component/UnauthorizedRouting.test.jsx, ?? src/pages/StockPage.jsx, ?? src/pages/StockPage.module.css, ?? tests/component/StockPage.test.jsx
- Files: src/pages/StockPage.jsx, src/pages/StockPage.module.css, src/routing/AppRouter.jsx, tests/component/StockPage.test.jsx, tests/component/UnauthorizedRouting.test.jsx

## T003 — 2026-12-11T22:17:30+00:00

Developer: Repaired review defect: handleCategoryChange now early-returns when re-clicking the active category, preventing permanent loading state with no request. Preserved attempt-1 search/category, combined-filter, abort/stale and no-matches implementation; added two reclick tests (initial «Усі» and active «Молочка») verifying no extra request, no loading text, retained data/order and aria-pressed.

Reviewer: T003 accepted: StockPage implements accessible combined search/category filtering with blank-search and «Усі» omission via endpoints, preserves global server counts, displays returned order directly, and aborts/ignores stale responses including errors; attempt-2 reclick regression is fixed and tested. Scoped StockPage test change correctly scopes the category label assertion to the table.

Independent checks: 3 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/004-stock-management/runs/77a02763bfc144098b0ec70b2683eb04/T003/attempt-2` (local logs)

- npx vitest run tests/component/StockSearch.test.jsx tests/component/StockPage.test.jsx — Test Files 2 passed (2), Tests 20 passed (20), exit 0 (includes 2 new reclick-active-category tests)
- npx eslint --max-warnings 0 src/pages/StockPage.jsx tests/component/StockSearch.test.jsx tests/component/StockPage.test.jsx — exit 0
- npx prettier --check src/pages/StockPage.jsx tests/component/StockSearch.test.jsx — pass
- git diff confirms early return `if (nextCategory === category) return;` in handleCategoryChange
- .sdd/logs/004-stock-management/runs/77a02763bfc144098b0ec70b2683eb04/T003/attempt-2/focused-check.txt

## T004 — 2026-12-11T22:28:20+00:00

Developer: Wired shared /stock/:id in src/routing/AppRouter.jsx (inside existing RequireAuth/AppLayout branch) to new src/pages/ProductPage.jsx + ProductPage.module.css, adapting m04 to desktop. Shows supplier name with delivery days, localized category/status (+«Склад» return link to /stock), measures dl (Залишок / Витрата-день / Вистачить), FEFO Партії in supplied order with received date, status pill, text balance and aria-hidden CSS bar, dated expiry («Термін до: dd.mm.yyyy» or —), and Останні рухи in supplied order (localized type, quantity+unit, timestamp, staff) — no client sorting/classification. Localized units/categories/statuses/movements, uk-UA decimals, ISO-split calendar dates; loading (role=status), 403 denied, 404/invalid-ID missing (no retry), generic failure with Повторити retry. AbortController + active flag keyed by requestedId; invalid IDs render missing without a request. Informational: e2e specs still expecting post-load heading «Продукт» are expected stale now that the h1 is the product name; T005 owns the browser journey, so e2e untouched. Full project verification left to Ralph.

Reviewer: T004 acceptance criteria met: shared /stock/:id wired to ProductPage with m04 desktop adaptation, supplier/measures/FEFO batches with dated warnings, text+CSS balance bars, recent movements and «Склад» return per data-model.md; component tests cover linked/direct entry, supplied order, independent empties, loading, 403, 404, retry and abort/late-response handling, with product-42 and route-guard coverage preserved (64 tests pass). Informational only: tests/e2e/routes.spec.js and routing-shell.spec.js still expect post-load heading «Продукт» whereas h1 becomes the product name after load per m04; already flagged by implementer as stale e2e expectation owned by T005, outside T004 component/routing scope and not a blocker to this task.

Independent checks: 4 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/004-stock-management/runs/d80df29467df4ac4a16b050178b9d117/T004/attempt-1` (local logs)

- src/pages/ProductPage.jsx
- src/pages/ProductPage.module.css
- src/routing/AppRouter.jsx
- tests/component/ProductPage.test.jsx
- npm run test:unit -- ProductPage — 13 passed (previous session)
- npm run test:unit -- ProductPage AppRouter StockPage — Test Files 3 passed (3), Tests 62 passed (62) — re-run this session
- npx eslint src/pages/ProductPage.jsx src/routing/AppRouter.jsx tests/component/ProductPage.test.jsx — clean (ESLINT_OK) — re-run this session
- npx prettier --check src/pages/ProductPage.jsx src/pages/ProductPage.module.css src/routing/AppRouter.jsx tests/component/ProductPage.test.jsx — all matched files pass (PRETTIER_OK) — re-run this session
- npm run build — vite build succeeded, 139 modules transformed (previous session)

## T005 — 2026-12-11T23:18:02+00:00

Developer: Attempt-3 npm run verify failure was host-load timeout flake, not a T005 defect: all 7 failing tests (auth-recovery, auth-reset, bootstrap, layout, mock-mode) pass in isolation (39 passed), stock.spec.js passes 6/6 (Employee+Owner x desktop+mobile plus signed-out), neighbours routes+routing-shell pass 108/108, lint/format pass, mockBootstrap unit passes. No code change was required in attempt-4; preserved attempt-1..3 work unchanged. Full verify remains Ralph's independent gate and may still flake under the observed host load (load avg 12+).

Reviewer: stock.spec.js covers sign-in → Склад → category/search → product 42 → back for Employee and Owner on desktop and mobile, asserting global/filtered counts, filtered rows, desktop/mobile row formats, earliest batch and 3 movements, plus signed-out redirects; Employee hidden admin links and Owner-only route redirects are asserted in stock.spec.js and expired-session redirect is covered by existing routes.spec.js. Existing neighbour tests were updated only for the real product heading/fixture endpoints and product-page scroll/focus order. No baselines or manifests added; temporary captures remain attachments only. Ralph independent npm run verify passed in attempt-4 (check-01 exit 0: 763 unit, 185 e2e, 14 visual).

Independent checks: 1 commands passed (including any expected-negative probes); see local logs.

Evidence: `.sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4` (local logs)

- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/attempt3-failures-rerun.log (39 passed, EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/stock-focused.log (6 passed, EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/neighbours-e2e.log (108 passed, EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/unit-mockBootstrap.log (6 passed, EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/lint.exit (EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-4/probes/format.exit (EXIT=0)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-3/probes/neighbours-e2e.log (prior 108 passed, reused)
- .sdd/logs/004-stock-management/runs/c4b7a942201a4a3f99de0c697b70627b/T005/attempt-3/check-01.log (original verify failure, 763 unit passed)
