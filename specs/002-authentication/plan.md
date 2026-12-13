# Implementation Plan — Authentication and Account Recovery

**Branch** `002-authentication` · **Date** 2026-11-30 · [Feature specification](spec.md)

## Summary

Replace the public route placeholders with six authentication views and extend the existing AuthProvider to restore backend sessions, sign in, sign out and reconcile password reset. Preserve the five approved clarifications, the role hierarchy, and all foundation routing and verification coverage. Use the [published OpenAPI](../../docs/api/authentication.openapi.yaml) and [backend handoff](../../docs/api/backend-handoff.md). The [feature contract](contracts/authentication.openapi.yaml) is the comparison source for T001.

## Technical Context

| Area | Baseline and scope |
|---|---|
| Platform | Single desktop/mobile React application. JavaScript and JSX, Node 24.15.0 and npm 11.12.1, Vite, React Router, React Context, Fetch, CSS Modules, CSS custom properties and local Inter. |
| Storage | Backend session and recovery authority in Spring Boot. Frontend holds transient identity, CSRF and form state in memory. Browser owns the opaque cookie. |
| Verification | Vitest, React Testing Library, MSW, Playwright Chromium, ESLint and Prettier. `npm run verify` is mandatory. |
| Scope and goals | Six views on five public routes and session-aware access across the 13 existing route patterns. Single-flight checks and submissions. No new latency target or dependencies. |
| T001 evidence | The maintainer-approved observable policies are recorded in the [published handoff](../../docs/api/backend-handoff.md). The scoped T001 checkpoint records approval of the current contract and task list together. |

## Constitution Check

Pre-design review and post-design recheck found no architectural or tooling deviation proposed. The plan is ready for review. Implementation remains gated on the following evidence and approvals.

| Principle | Plan evidence and gate |
|---|---|
| I. Specification first | The five approved clarifications remain in the spec. Use the [traceability matrix](quickstart.md#requirements-to-test-traceability) to review the task list and its evidence. Resolve recorded design or contract conflicts before affected work. |
| II. Architecture | Retain router, layouts, guards, navigation, alerts boundary, AuthProvider and useAuth. Endpoint definitions and any thin useApi wiring follow the component diagram and call the shared client. |
| III. Contract first | The maintainer has published the OpenAPI 3.1.0 contract and recorded OpenAPI Generator CLI 7.28.0 as the shared validator. Complete T001 before API-dependent work. Spring Boot owns production authority. Implementation, deployment and integration tests are tracked as future backend acceptance evidence. |
| IV. Design | Use exact indexed exports, local typography and existing tokens. Preserve the approved masked hint and sign-out placement. Approve screenshots separately. |
| V. Quality | Keep every existing gate and prove both role and lifecycle behavior. |
| VI. Mock first | Existing serve-only MSW gate, contract-backed fixtures, no backend dependency for frontend verification. |
| VII. Security | Opaque HttpOnly cookies, credentialed fetch, contextual 401 and CSRF, server authorization and revocation. |
| VIII. Controlled development | Later tasks are independently verified in Ralph mandatory mode. Human checkpoints protect the API and visuals. |

## Project Structure

- Planning artifacts in this feature are [research.md](research.md), [data-model.md](data-model.md), [quickstart.md](quickstart.md) and [contracts/](contracts/).
- Extend `src/auth/AuthProvider.jsx` and `src/auth/useAuth.js`, `src/routing/AppRouter.jsx`, `RequireAuth.jsx` and existing `RequireOwner.jsx`. Keep `src/App.jsx` composition and browser bootstrap responsibilities.
- Add auth pages under `src/pages/auth/` with colocated CSS Modules. Extend `src/layouts/PublicLayout.jsx` for public chrome and integrate the approved sign-out affordance via `src/layouts/AppLayout.jsx`. Reuse `src/styles/tokens.css`.
- Extend `src/api/client.js` compatibly, add auth endpoint definitions under `src/api/`, and register handlers through `src/api/mocks/browser.js`. Keep existing `tests/unit`, `tests/component`, `tests/e2e`, `tests/fixtures` and `tests/visual` structure.

## Session and HTTP integration

- Today the provider accepts launch-scoped `initialRole`, exposes `role`, `invalidateSession`, `request` and `protectedRequest`. AppRouter nests the same context value with the protected request function inside the authenticated layout. Extend that owner and preserve the request scoping and existing guard rules. Keep direct injection confined to controlled tests or migrate tests to controlled HTTP without losing their coverage. Real bootstrap, including development mock mode, discovers the session through the contract.
- `createApiClient` always applies `credentials: 'include'`, strips caller-supplied CSRF headers, and injects `X-XSRF-TOKEN` using synchronous `requiresCsrf(url, options)` and `getCsrfToken()`. Acquire the token before dispatch, sharing a generation-bound acquisition promise. Login, logout, request/resend, link verification and reset all use CSRF under the approved contract. Refresh on the next unsafe action after login, logout, reset or a current-session loss. Explicit pre-mutation CSRF rejection can trigger one refresh and retry. Transport failures require user retry or authoritative reconciliation.
- Current `onUnauthorized` fires on every 401 for its configured client before error decoding and takes no context. Extend per-request context or wrap protected calls to bind invalidation to the captured generation. Discovery interprets its own missing-session response. Login and other public errors stay local. Forbidden and CSRF errors preserve identity. Extend error metadata additively and keep optional decoders, field mappers, HTTP/transport/decode kinds, AbortSignal, and empty success support. Strictly decode required success bodies, including missing body and unknown roles.
- Follow the [state transitions](data-model.md#frontend-transitions). Deduplicate discovery, serialize session mutations and isolate form results from session reconciliation. Coordinate server session rotation, revoke checks and discovery that never sets or clears the session cookie to cover late browser cookie writes. On bfcache restore of a protected page, withhold protected UI while rechecking or honoring the current invalidated state.
- Place «Вийти» in the bottom of the desktop Sidebar and in the mobile header or a suitable location outside BottomNav. Retain the real Owner home capture at port 5176. T014 combines sign-out, tests and manual adoption of both changed shell PNGs. Full mandatory verification compares the exact adopted bytes before the human commit.

## Views and references

All filenames are verified in `docs/design/screens/`. The desktop references share green branding and examples on the left and task content on the right. The mobile references use a single content column, mobile-specific placement and spacing, and no simulated OS chrome. Reuse public chrome, field and feedback patterns, password visibility controls and the common status layout where the markup is genuinely shared.

| View and route | Desktop export | Mobile export | Design and states |
|---|---|---|---|
| Вхід, `/login` | `d04_vkhid 1.png` | `m01_vkhid 1.png` | Desktop password toggle. Mobile branded card and no toggle. Default, validation, pending, invalid credentials and retry. Successful submission goes to `/`. |
| Відновлення пароля, `/forgot-password` | `d05_zabuly_parol 1.png` | `m08_zabuly_parol 1.png` | Email field, primary request action and sign-in links. Preserve input on validation or service failure. |
| Перевірте пошту, `/forgot-password/sent` | `d06_lyst_nadislano 1.png` | `m09_lyst_nadislano 1.png` | Masked submitted address, spam guidance, one-hour lifetime, countdown/resend, return and back actions. Direct-entry fallback sends users to the request form or login. |
| Новий пароль, `/reset-password?token=…` | `d07_novyi_parol 1.png` | `m10_novyi_parol 1.png` | Verify before displaying fields. Two masked fields and toggles, live requirement feedback, retryable verification and save errors. Display only the approved masked recovery email after successful verification. |
| Пароль змінено, `/reset-password/done` | `d08_parol_zmineno 1.png` | `m11_parol_zmineno 1.png` | Success icon and sign-in action on confirmed reset. Neutral direct-entry fallback. |
| Посилання недійсне, same reset route | `d09_posylannia_nediisne 1.png` | `m12_posylannia_nediisne 1.png` | Invalid-link status, new link action and login link. Clear previously entered passwords. |

Use `00_styli_ta_komponenty 1.png` as the shared reference. The email export `e01_lyst_vidnovlennia 1.png` guides backend content and uses an illustrative URL. The action and fallback must use the documented reset route.

Use semantic forms and native labels, Ukrainian accessible names, field-linked errors and requirements, visible focus, keyboard submit, sensible autocomplete, and keyboard-operable visibility buttons that preserve focus and value. Focus the first invalid field or changed view heading as appropriate. Expose pending and error transitions through status regions. Make the countdown readable without announcing every tick. Use existing layout and token patterns for unsupplied loading, failure and fallback states.

## Mock and fixture strategy

- Register auth handlers via `startBrowserMocks(...handlers)` before React renders. Preserve Vite's `MOCK_SERVE`, `DEV` and exact `VITE_USE_MOCKS=true` checks, serve-only worker asset, production chunk scan and both preview build modes. Keep the Node MSW test server for integration and inject clocks, deterministic token sequences and response delays.
- Move the existing `VITE_MOCK_ROLE` presets to mock discovery initialization. Use a reload-safe, isolated in-memory scenario store behind dev-only Vite middleware for interactive flows. Test-owned origins or isolated scenario partitions prevent state bleed and enable multiple simulated sessions. Page MSW handlers translate the agreed endpoints to that store. Controlled scenario selection belongs to the test/dev harness, outside application routes and production bundles. Keep test credentials and recovery secrets out of browser storage. Use controlled state setup for multi-session revocation, without claiming browser MSW validates real HttpOnly behavior.
- Exercise anonymous and both roles, credential rejection, successful login and reload, expiry, sign-out success and failures, known/unknown request and resend outcomes, cooldown/stricter limits, all valid and unusable token dispositions, reset, old/new password verification, revocation, access denial, decoding, server and transport failures. Test scripts own deadlines and overrides. Static role seeding must never recreate a logged-out fixture's session on reload.

## Work sequence and Ralph v2

1. Approve the published contract and current task list through the scoped T001 checkpoint and complete T001 before endpoint work. Resolve reference conflicts before dependent UI or fixture changes.
2. Develop shared validation vectors, client integration and deterministic mock infrastructure in independently testable increments.
3. Extend session restoration and guards, then wire sign-in and sign-out with targeted role, expiry and races tests.
4. Add recovery request and confirmation, then token verification, reset and done states. Validate each view and failure branch before dependent flow work.
5. Prove full lifecycle, production isolation and accessibility. Record candidate evidence and complete human adoption before mandatory authentication comparisons.

T001 uses the read-only contract evidence verifier and mandatory project checks. Future feature configuration follows `.sdd/templates/ralph.feature.json` schema version 2 with `branches`, `verification.profile: mandatory`, feature commands, task checks, an empty default image list and task-specific references. Global `project-verify` from `.sdd/config.json` runs throughout. Add targeted checks without replacing it. Approved contracts are human-controlled under protected `docs/api/`. Finalize task mappings after task generation.

Sessions have a 30-minute idle timeout and 12-hour absolute lifetime with no remember-me. Only successful authenticated business operations refresh idle expiry, capped at the absolute deadline. Failed, anonymous and recovery requests, CSRF acquisition and discovery do not refresh idle expiry. Do not poll to keep sessions alive. `expiresAt` is absolute UTC expiry and the server remains authoritative.

Keep the existing read-only visual gate and its missing/mismatch behavior. Define a separate candidate command and capture 12 auth PNGs at 1440×900 and 390×844. Follow the [reference environment and adoption sequence](quickstart.md#visual-evidence-and-adoption). Use Ralph `manual_baseline` with `baseline_paths`, `candidates`, `approval_evidence` and the task-specific `candidate_checks` lists in [tasks.md](tasks.md#future-ralphjson-recommendations). T013 and T024–T026 supply candidate integrity checks using supported required_files and read-only validators on ignored outputs. After T027 human adoption, T028 adds the auth comparator to `test:visual` without weakening shell coverage. Agents and controller never adopt or replace approved PNGs.

## Complexity Tracking

No constitutional deviation is proposed. The development-only state store addresses the browser worker's inability to retain resolver state across reloads. Keep it limited to contract fixtures and verify production exclusion.
