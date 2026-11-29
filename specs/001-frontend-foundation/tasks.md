---
description: "Dependency-ordered implementation tasks for the zapasOk frontend foundation"
---

# Tasks — Frontend Foundation

**Input** — [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [interface contracts](contracts/interfaces.md), [quickstart](quickstart.md)  
**Prerequisites** — Human approval of the task list, [AGENTS.md](../../AGENTS.md), and [constitution](../../.specify/memory/constitution.md)

## Format and iteration rules

Task lines use `- [ ] Tnnn [P] [USn] Description`. The story marker appears only in story phases. `[P]` marks work with an independent prerequisite chain and disjoint implementation files within a phase. Paths are relative to the repository root unless linked.

Before each iteration, read the sources above, this task list, and the progress log, then inspect the relevant code. Choose the first unchecked task whose prerequisites are complete. Use the existing progress log or, if none is configured or present, start `specs/001-frontend-foundation/progress.md` during implementation. Complete one task, run its commands and applicable configured gates, record the task result, then stop. Mark the task complete only after its acceptance criteria and applicable checks pass. If verification fails, correct the issue within the selected task and rerun the affected checks. If a check still fails or cannot run, stop owned processes, record the failing command and observed result, leave the checkbox open, and stop the iteration. Do not start a dependent task. When human approval is required, record the exact decision or artifacts awaiting review, leave the task open, and stop. Only the human can approve and adopt visual baselines and complete T018.

Report the selected ID, changed files, commands actually run, their observed outcomes, blockers, and whether human approval is required. Preserve the diagrams, design exports, approved docs, SDD infrastructure and notification scripts. Keep the controller, live authentication, actual CSRF acquisition, server authorization and business operations outside this work. Resolve dependency conflicts using compatible stable pins and record changes. Do not use `--force` or `--legacy-peer-deps`.

### Bootstrap quality gates

| Available after successful task | Gate |
| --- | --- |
| T001 | Locked clean install, build, bounded development and preview smoke |
| T002 | ESLint and Prettier checks |
| T003 | Unit and component tests |
| T025 | Playwright functional runner and owned browser servers |
| T022 | Application smoke and desktop/mobile evidence capture |
| T019 | Read-only visual regression against human-adopted baselines |
| T024 | Strict combined verification |

Execute in the listed dependency order. IDs are stable labels. Select tasks in document order using their prerequisite lines, including when a higher-numbered task appears before a lower-numbered task. Before each gate exists, record it as pending with its task ID. For T017–T018, candidate capture and review are evidence of their own objectives. Visual comparison is pending until T019 enables it. Once a gate is configured, an applicable failure blocks completion. Do not count skipped tests, empty suites or missing baselines as passing. Run verification without prompts, watch mode or baseline writes.

## Phase 1 — Setup

- [x] T001 Bootstrap the JavaScript/JSX Vite entry infrastructure and exact runtime dependency pins in `package.json`, `package-lock.json`, `.nvmrc`, `vite.config.js`, `index.html`, `src/main.jsx` and `.gitignore`.
  - Prerequisites — Approved task list and the runtime in [research.md](research.md), plus a POSIX shell and curl for bounded HTTP smoke. **FR-001, FR-011**
  - Acceptance — Clean install resolves dependencies without bypass flags. Dev and built preview return the application entry and its JS assets without a backend. The entry provides an empty mount with no user-facing screen. T022 introduces the first rendered shell. Ignore only relevant generated files and preserve existing entries.
  - Verify — `node --version && npm --version && npm ci && npm ls --depth=0 && npm run build`. Start each of `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` and `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` in an owned process. For each port run `curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-max-time 10 --max-time 3 http://127.0.0.1:5173/` or the equivalent command with port `4173`. For each response, fetch the entry script URL referenced in the returned HTML with `curl --fail --silent --show-error --max-time 3` and confirm it returns JS. Stop each owned process after the check.

## Phase 2 — Foundational Tooling

- [x] T002 Configure lint and formatting in `eslint.config.js`, `package.json`, `package-lock.json`, and applicable Prettier configuration.
  - Prerequisites — T001. **FR-011**
  - Acceptance — ESLint checks foundation code with zero warnings and Prettier runs in check mode. Each gate rejects deliberately invalid input and passes on the real tree after removing the temporary examples.
  - Verify — `npm run lint && npm run format:check && npm run build`. For negative checks use `printf 'const unused = 1;\n' | npm exec -- eslint --stdin --stdin-filename src/probe.js --max-warnings 0` and `printf 'const value={a:1}\n' | npm exec -- prettier --check --stdin-filepath src/probe.js`. Expect nonzero from each.

- [x] T003 Configure Vitest and React Testing Library in `vitest.config.js`, `package.json`, `package-lock.json` and `tests/component/RenderSmoke.test.jsx`.
  - Prerequisites — T002. **FR-010, FR-011**
  - Acceptance — A real jsdom test renders a test-owned React component and asserts its visible output without requiring application UI. Node-based unit tests can run separately from DOM tests within the same command. The script terminates after one run and fails on missing tests.
  - Verify — `npm run test:unit && npm run lint && npm run format:check && npm run build`.

- [x] T025 Configure Playwright in `playwright.config.js`, `tests/e2e/runner.spec.js`, `tests/fixtures/browser-smoke.html`, `package.json` and `package-lock.json`.
  - Prerequisites — T003 and access to a host that can provision Chromium system libraries per [research.md](research.md#repeatable-verification). **FR-010, FR-011**
  - Acceptance — Add the pinned Playwright dependency and install its Chromium during setup. Configure `test:e2e` to select functional tests and own loopback dev and preview servers with strict ports, finite startup and test timeouts, and cleanup on failure. If the preview project is selected, its owned startup runs the production build before starting preview so standalone verification never serves a stale build. Run a real browser test against test-owned Vite content and check that preview serves the built entry. Keep test fixtures outside the production build.
  - Verify — After the locked install, provision Chromium system libraries as described in research, run `npm exec -- playwright install chromium`, then `npm run build && npm run test:e2e -- tests/e2e/runner.spec.js`. Verify the browser check ran and the servers stopped.

## Phase 3 — User Story 1, Run the frontend locally (P1, MVP)

**Independent test** — Start with the backend stopped. Check the Ukrainian shell and reusable layout at desktop and mobile widths with controlled component inputs.

- [x] T022 [US1] Render the first Ukrainian React shell in `src/main.jsx`, `src/App.jsx`, `tests/component/App.test.jsx`, `tests/e2e/bootstrap.spec.js` and `tests/e2e/fixtures/viewports.js`.
  - Prerequisites — T025. **FR-001, FR-005, FR-010**
  - Acceptance — The backend-free shell renders in dev and built preview. Capture desktop and mobile Playwright attachments in this iteration and check visible Ukrainian text, contrast and any interactive targets present. Screenshot attachments are evidence only, with no baseline operations.
  - Verify — `npm run test:unit -- tests/component/App.test.jsx && npm run build && npm run test:e2e -- tests/e2e/bootstrap.spec.js`. Record both viewport attachments and measurements.

- [x] T004 [US1] Establish Figma-derived tokens and base styles in `src/styles/tokens.css`, `src/styles/base.css`, `src/App.jsx`, `tests/e2e/bootstrap.spec.js`, `package.json` and `package-lock.json`.
  - Prerequisites — T022 and the design export indexed by `docs/design/index.md`. **FR-005**
  - Acceptance — Shared palette, typography, spacing, radii and accessibility targets trace to [research.md](research.md#visual-system). Locally bundled Inter includes Cyrillic and loads without an external font request. Report any accessibility conflict for human resolution before changing approved design.
  - Verify — Check computed styles and Inter Cyrillic rendering inside the Playwright test using its owned servers. Run `npm run test:unit && npm run lint && npm run format:check && npm run build && npm run test:e2e -- tests/e2e/bootstrap.spec.js`. Attach both screenshots. Check rendered text pairs against 4.5:1 and applicable interactive targets against 44 × 44 CSS px as they become available. Record measured results and report design conflicts.

- [x] T005 [US1] Implement PublicLayout and a reusable Ukrainian placeholder in `src/layouts/PublicLayout.jsx`, `src/layouts/PublicLayout.module.css`, `src/pages/RoutePlaceholder.jsx`, `src/App.jsx` and `tests/component/App.test.jsx`.
  - Prerequisites — T004. **FR-001, FR-002, FR-005**
  - Acceptance — The runnable shell uses the public layout with semantic main content, a visible Ukrainian heading and responsive gutters. The layout can host the router outlet in the next phase.
  - Verify — `npm run test:unit -- tests/component/App.test.jsx && npm run build`. Run `npm run test:e2e -- tests/e2e/bootstrap.spec.js` and retain both screenshot attachments. Measure text contrast against 4.5:1 and any introduced interactive targets against 44 × 44 CSS px at both widths. If no interactive target is present, record that check as inapplicable.

- [x] T006 [US1] Implement the authenticated layout and responsive navigation views in `src/layouts/AppLayout.jsx`, `src/layouts/AppLayout.module.css`, `src/components/Sidebar.jsx`, `src/components/BottomNav.jsx`, `tests/component/AppLayout.test.jsx`, `tests/e2e/layout.spec.js`, `tests/fixtures/layout.html`, `tests/fixtures/layout.jsx`, `package.json` and `package-lock.json`.
  - Prerequisites — T005. **FR-001, FR-002, FR-005**
  - Acceptance — Both navigation views render the same passed-in items, layout exposes an outlet and leaves an integration point for AlertsBell. At the planned viewports the corresponding navigation surface is visible and usable by keyboard. Test the layout with a router and controlled items. Ensure the planned React Router dependency is pinned by this task. Use a Playwright-only Vite-served fixture with controlled navigation items. Keep the fixture outside the production entry graph.
  - Verify — `npm run test:unit -- tests/component/AppLayout.test.jsx && npm run build`. Run `npm run test:e2e -- tests/e2e/layout.spec.js`. Assert viewport visibility and keyboard access, measure target sizes and representative text contrast, and attach both screenshots.

## Phase 4 — User Story 2, Verify route access by role (P1)

**Independent test** — Use provider-controlled state to exercise all 39 documented route/session outcomes, then check role navigation and the wildcard separately.

- [x] T007 [US2] Introduce ephemeral session state via `src/auth/AuthProvider.jsx`, `src/auth/useAuth.js` and `tests/component/AuthProvider.test.jsx`.
  - Prerequisites — T006. **FR-002, FR-004, FR-008**
  - Acceptance — Implement [data-model.md](data-model.md) **Session state.role** and **Session state.lifecycle**. Anonymous is the default, test-provided Employee and Owner are valid, and invalidation returns to anonymous. Reject invalid controlled roles without granting access. No session value goes to persistent storage.
  - Verify — `npm run test:unit -- tests/component/AuthProvider.test.jsx && npm run build`.

- [x] T008 [US2] Wire the guarded route tree in `src/routing/AppRouter.jsx`, `src/routing/routes.js`, `src/routing/RequireAuth.jsx`, `src/routing/RequireOwner.jsx`, `src/App.jsx`, `tests/component/AppRouter.test.jsx`, `tests/e2e/routing-shell.spec.js`, `tests/fixtures/routing.html` and `tests/fixtures/routing.jsx`.
  - Prerequisites — T007 and T025. **FR-001–FR-005**
  - Acceptance — Register all 13 paths with the correct layouts and guards, including access to public routes for all session states and the reset query without disclosure. Trace configuration to [data-model.md](data-model.md) **Route entry.path pattern**, **Route entry.Ukrainian placeholder label** and **Route entry.access classification**. Cover representative allow and deny cases for each guard. Keep route navigation minimal until T026 and expose no Owner links prematurely. Use a Vite-served test-only entry that renders the actual App and router with a controlled provider input. Keep the entry outside the production graph and leave the normal bootstrap anonymous.
  - Verify — `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run build && npm run test:e2e -- tests/e2e/routing-shell.spec.js`. Capture the integrated public and authenticated layouts and the anonymous redirect at both widths. Review the captures, measuring contrast and applicable target sizes for changes introduced here.

- [x] T026 [US2] Connect role-aware navigation and complete the route matrix in `src/routing/routes.js`, `src/routing/AppRouter.jsx`, `src/layouts/AppLayout.jsx`, `tests/component/AppRouter.test.jsx` and `tests/e2e/routing-shell.spec.js`.
  - Prerequisites — T008. **FR-002–FR-005, FR-010**
  - Acceptance — Use one shared set of links for both navigation views, traced to [data-model.md](data-model.md) **Route entry.navigation visibility**. Assert that Employees never see Owner links and Owners see the approved links at both widths. Verify all 39 route/session combinations in component tests. Record component ownership, the deferred useApi and endpoint boundaries, and confirm layouts and pages do not bypass the client.
  - Verify — `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run test:e2e -- tests/e2e/routing-shell.spec.js && npm run build`. Capture the integrated navigation on desktop and mobile, verify keyboard access, and measure new text contrast and target sizes.

- [x] T009 [US2] Add the 404 fallback in `src/pages/NotFound.jsx`, `src/pages/NotFound.module.css`, `src/routing/AppRouter.jsx`, `tests/component/AppRouter.test.jsx` and `tests/e2e/bootstrap.spec.js`.
  - Prerequisites — T026. **FR-005, FR-012**
  - Acceptance — A representative unknown URL shows a Ukrainian 404 in each session state. The wildcard sits outside both guards and the documented route count remains 13. Style follows the design system.
  - Verify — `npm run test:unit -- tests/component/AppRouter.test.jsx && npm run build`. Extend the browser smoke in `tests/e2e/bootstrap.spec.js` with the unknown URL and run `npm run test:e2e -- tests/e2e/bootstrap.spec.js` to capture it at both widths. Verify the new text against 4.5:1 contrast and any new interactive targets against 44 × 44 CSS px. Record inapplicable target checks if the view has no controls.

## Phase 5 — User Story 3, Verify integration without a live service (P1)

**Independent test** — Drive the client with synthetic responses, exercise session invalidation and the development gate, and verify production isolation through T016.

- [ ] T010 [US3] Implement the centralized credentialed Fetch client in `src/api/client.js` and `tests/unit/client.test.js`.
  - Prerequisites — T009. **FR-006, FR-007, FR-009**
  - Acceptance — Implement [data-model.md](data-model.md) **HTTP request options.target URL**, **HTTP request options.Fetch options**, **HTTP request options.CSRF applicability**, **HTTP request options.token**, **HTTP result or error.payload**, **HTTP result or error.kind**, **HTTP result or error.status** and **HTTP result or error.field details**. Assert credential inclusion, header preservation, applicable and inapplicable CSRF rules, no token case, successful and bodyless responses, status preservation, mapped field errors, transport errors, decoding failure and cancellation. Include pre-supplied mixed-case CSRF headers under matching, nonmatching and missing-token conditions as specified in the [HTTP interface](contracts/interfaces.md#http-client). Use injected Fetch fixtures and caller-owned synthetic data.
  - Verify — `npm run test:unit -- tests/unit/client.test.js && npm run build`.

- [ ] T011 [US3] Wire unauthorized outcomes to the session and route boundary in `src/api/client.js`, `src/auth/AuthProvider.jsx`, `src/routing/AppRouter.jsx` and `tests/component/UnauthorizedRouting.test.jsx`.
  - Prerequisites — T010. **FR-004, FR-006**
  - Acceptance — A fixture 401 from a protected context invalidates controlled state and reaches login. Repeated public 401s leave the route usable. A 403 retains the session. Keep routing out of the Fetch client and use an explicit signal to the session boundary.
  - Verify — `npm run test:unit -- tests/component/UnauthorizedRouting.test.jsx tests/unit/client.test.js && npm run build`.

- [ ] T012 [US3] Add test-owned HTTP interception in `tests/fixtures/httpHandlers.js`, `tests/fixtures/mswServer.js`, `tests/unit/client.http.test.js`, `package.json` and `package-lock.json`.
  - Prerequisites — T011. **FR-008, FR-009, FR-010**
  - Acceptance — Implement [data-model.md](data-model.md) **Controlled response.method/path match**, **Controlled response.status**, **Controlled response.body** and **Controlled response.transport failure**. Test success, empty, validation, unauthorized, forbidden, server error and network failure using MSW at the HTTP boundary. Reset overrides and close the server. Fixtures stay outside the production source tree and define no project endpoints.
  - Verify — `npm run test:unit -- tests/unit/client.http.test.js && npm run build`.

- [ ] T013 [US3] Add gated browser MSW startup in `src/api/mocks/browser.js`, `src/main.jsx`, `vite.config.js`, `dev-public/mockServiceWorker.js`, `tests/unit/mockBootstrap.test.js`, `tests/e2e/mock-mode.spec.js`, `tests/fixtures/browser-mock.html`, `tests/fixtures/browser-mock.js` and `playwright.config.js`.
  - Prerequisites — T012. **FR-008, FR-009**
  - Acceptance — Require Vite serve, development mode and the exact flag string `true`. Await startup and surface errors. Use a serve-only worker asset and exclude the worker and bootstrap from every build, including a development override. Provide no placeholder API handlers for actual operations.
  - Verify — `npm run test:unit -- tests/unit/mockBootstrap.test.js && env NODE_ENV=development VITE_USE_MOCKS=true npm run build -- --mode development && test ! -e dist/mockServiceWorker.js`. Run `npm run test:e2e -- tests/e2e/mock-mode.spec.js` against the flagged development server. The test-only harness uses the gated worker, a synthetic handler and the shared client to prove real interception without a backend. T023 extends this check to disabled settings.

- [ ] T023 [US3] Verify the development mock flag matrix in `tests/e2e/mock-mode.spec.js` and `playwright.config.js`.
  - Prerequisites — T012, T013 and T025. **FR-006, FR-008–FR-010**
  - Acceptance — Extend the browser HTTP check from T013 to prove that the worker does not register when the flag is absent or false. Retain the positive interception assertion with the flag exactly true. Keep the harness, handler and fixture path out of builds and the app's routes.
  - Verify — `npm run test:e2e -- tests/e2e/mock-mode.spec.js`.

- [ ] T014 [US3] Supply validated development-only roles in `src/api/mocks/sessionFixture.js`, `src/main.jsx`, `src/App.jsx`, `.env.example`, `tests/unit/sessionFixture.test.js`, `playwright.config.js` and `tests/e2e/bootstrap.spec.js`.
  - Prerequisites — T023. **FR-004, FR-008**
  - Acceptance — Launch-scoped fixtures use the browser mock gate. Support Anonymous, Employee and Owner, with unrecognized values anonymous. Pass state into the existing provider without localStorage, credentials, auth endpoints or a production role switch.
  - Verify — `npm run test:unit -- tests/unit/sessionFixture.test.js && npm run build`. Extend the browser smoke to open an Owner route under the flagged Owner launch and check empty credential storage. Run `npm run test:e2e -- tests/e2e/bootstrap.spec.js`. T015 covers the full route matrix.

## Phase 6 — User Story 4, Reproduce verification and builds (P2)

**Independent test** — Run the documented clean setup and each verification script. Confirm finite exit status and read-only comparisons in the reference environment.

- [ ] T015 [US4] Extend browser access coverage in `playwright.config.js` and `tests/e2e/routes.spec.js`.
  - Prerequisites — T014 and T025. **FR-003, FR-004, FR-010, FR-012**
  - Acceptance — Test all 39 combinations, both navigation variants, direct URLs and representative reloads, reset query and the 404 in each state. Capture desktop and mobile evidence of the real authenticated shell and assert no stored mock credentials in each controlled role.
  - Verify — `npm run test:e2e -- tests/e2e/routes.spec.js`.

- [ ] T016 [US4] Add the production isolation scenario in `tests/e2e/production-isolation.spec.js`, `playwright.config.js`, `vite.config.js` and `package.json`.
  - Prerequisites — T015 and T023. **FR-008, FR-010, FR-011**
  - Acceptance — Standalone E2E runs two isolated builds with mocks and an Owner fixture enabled, one normal and one with the development override. Use build module metadata that maps emitted chunks to source IDs. Fail if either build includes MSW, browser mock bootstrap, role fixture or browser harness modules, or includes the worker asset. Preview each build on an origin distinct from development in a clean context. Assert zero registrations, zero stored mock credentials, redirects to `/login` from both `/stock` and `/purchase`, and working public and 404 views.
  - Verify — `npm run test:e2e -- tests/e2e/production-isolation.spec.js`. The owned jobs run `env VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build` with NODE_ENV unset, and `env NODE_ENV=development VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build -- --mode development`. Keep their output paths separate and retain module-exclusion and preview assertions for both.

- [ ] T017 [US4] Capture visual candidates in `tests/visual/capture.spec.js`, `playwright.config.js`, `package.json`, `tests/visual/shellCapture.js`, `.gitignore` and ignored `.visual-candidates/`.
  - Prerequisites — T016. **FR-005, FR-010**
  - Acceptance — At minimum, capture one desktop and one mobile authenticated shell in the reference environment as `shell-desktop.png` and `shell-mobile.png`. Use fixed viewport, DPR, time, locale and theme, loaded local fonts and deterministic roles. Implement [data-model.md](data-model.md) **Visual baseline.viewport**, **Visual baseline.browser/run environment** and candidate **Visual baseline.image**. Share the exact URLs, fixture roles, capture targets, settings and names with T019 in shellCapture. Save reviewable images in the dedicated directory outside Playwright output cleanup. Record exact environment, paths and image hashes in the progress log. Stop after generation and handoff.
  - Verify — `npm run test:visual:candidates`. Confirm both artifacts are readable and no baseline path was written. This candidate command is separate from the read-only gate.

- [ ] T018 [US4] **Human approval required** — Review and adopt the candidate screenshots in `tests/visual/baselines/` and record approval in the implementation progress log.
  - Prerequisites — T017. **FR-005, FR-010**
  - Acceptance — The human reviews each candidate against Figma, reviews accessibility and Ukrainian text, and records the exact approved artifacts and environment. Implement [data-model.md](data-model.md) **Visual baseline.human approval evidence** and approved **Visual baseline.image**. Only the human promotes approved candidates into the baseline paths or replaces existing baselines. Report any required design resolution. An automated session stops with this task open if approval or adoption is missing.
  - Verify — Review the candidate artifacts from T017. Run `cmp .visual-candidates/shell-desktop.png tests/visual/baselines/shell-desktop.png && cmp .visual-candidates/shell-mobile.png tests/visual/baselines/shell-mobile.png` and record the outcomes in the progress log.

- [ ] T019 [US4] Enable the read-only visual gate in `tests/visual/shell.spec.js`, `playwright.config.js` and `package.json`.
  - Prerequisites — T018. **FR-005, FR-010, FR-011**
  - Acceptance — The visual command uses the shared capture helper from T017 and compares both viewports against approved assets. Verify that approved image hashes are identical before and after positive and negative runs. Missing or mismatched baselines fail with diagnostics and no writes to approved paths. Exclude the explicit candidate project from ordinary visual, functional and combined verification.
  - Verify — `npm run test:visual` in the reference environment. Use a temporary verification config for the missing-image case and run `npm exec -- playwright test --config playwright.visual-negative.config.js --update-snapshots=none`. Run against a separate empty baseline directory, then against disposable copies with a deliberately mismatched image. Confirm both runs fail for their expected reasons with diagnostics and no baseline writes. Remove the temporary config afterward. The normal command passes against the approved copies.

## Phase 7 — Polish and final validation

- [ ] T024 Add the strict combined script in `package.json`.
  - Prerequisites — T019. **FR-010, FR-011**
  - Acceptance — Run lint, format check, unit/component tests, build, functional E2E and read-only visual comparison in the contracted order. Propagate the first nonzero result.
  - Verify — `npm run verify`. Confirm the command chain is fail-fast and excludes candidate capture.

- [ ] T020 Document reproducible contributor setup in `docs/development.md`.
  - Prerequisites — T024. **FR-001, FR-008, FR-011**
  - Acceptance — Document prerequisites, locked install, Chromium setup, backend-free startup, environment and role settings, every npm command including the combined command, production preview and SPA host behavior, screenshot environment and human approval procedure. Preserve original project documentation.
  - Verify — Follow the documented steps through `npm ci && npm run verify`. Use the bounded dev and preview checks from T001.

- [ ] T021 Validate the completed clean-checkout workflow from `docs/development.md` and record final evidence in the implementation progress log.
  - Prerequisites — T020. **FR-010, FR-011, SC-001–SC-005**
  - Acceptance — `verify` runs lint, formatting, unit/component tests, build, E2E and visual in order and propagates a failure without swallowing it. All gates pass from a clean locked setup in the reference environment and approval evidence exists for each compared screenshot. Record actual results against SC-001–SC-005 before marking the feature complete.
  - Verify — `npm ci && npm run verify`. Check the command chain and suite reports for omissions, skipped coverage and baseline writes.

## Dependencies and Execution Order

```text
T001 → T002 → T003 → T025
  → US1: T022 → T004 → T005 → T006
  → US2: T007 → T008 → T026 → T009
  → US3: T010 → T011 → T012 → T013 → T023 → T014
  → US4: T015 → T016 → T017 → T018 (human) → T019
  → T024 → T020 → T021
```

US1 demonstrates backend-free startup and layouts. US2 demonstrates role policy with fixture-provided state. US3 adds integration infrastructure and uses T016 for the final production isolation evidence. US4 makes browser and visual checks reproducible. The final phase documents the workflow and runs all gates.

### Parallel opportunities

The selected execution graph is sequential. No tasks carry `[P]` because each phase consumes the prior slice or changes shared setup files. Within verification, independent checks may be run separately once configured. The task's completion still depends on all applicable checks.

### Implementation strategy

Complete setup through T025 and then T022 and T004–T006 for the runnable-shell MVP. Verify each story independently at its checkpoint before advancing. Keep one validated task per implementation session and stop at the human visual approval gate. The MVP is a checkpoint. Feature completion requires T021.
