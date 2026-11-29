# Implementation Plan — Frontend Foundation

**Feature** — `001-frontend-foundation`  
**Workspace branch** — `master`  
**Date** — 2026-11-29  
**Input** — [Approved feature specification](spec.md)

## Summary

Build a backend-independent React shell that preserves the original component and routing diagrams. Provide shared styling, role-aware routes, a centralized HTTP client, explicitly enabled development mocks, and reproducible verification. Deliver the 13 documented routes and the Ukrainian 404 fallback with simple placeholders. Business behavior and API definitions belong to later features.

## Technical Context

| Area | Plan |
| --- | --- |
| Runtime | Node.js 24.15.0 LTS and bundled npm 11.12.1 as the reproducible reference |
| Frontend | JavaScript, JSX, React, Vite, React Router in declarative mode, React Context, CSS Modules and CSS custom properties |
| Integration | Fetch API, MSW browser and Node integrations, ephemeral fixture roles |
| Testing | Vitest and React Testing Library, jsdom for component tests, Playwright Chromium for browser checks |
| Quality | ESLint flat config, Prettier check mode, exact direct dependency pins and npm lockfile |
| Deployment | Static SPA assets. Document host fallback to the SPA entry for deep links. Vite preview serves local validation. |
| Storage and scale | No application persistence. Three session states, 13 documented route patterns, one fallback, and desktop/mobile shell validation. No throughput target is specified. |

See [research](research.md) for the dependency set, assumptions, and design values.

## Constitution Check

| Principle | Pre-research and post-design assessment |
| --- | --- |
| I. Specification-first | Pass for planning. Trace work to FR and SC identifiers. Task approval precedes implementation. |
| II. Architecture | Pass. Declarative route nesting and component ownership follow the original diagrams. |
| III. API contract-first | Pass. The [interface notes](contracts/interfaces.md) cover routing and client behavior. All HTTP examples use fixture semantics. Live operations require approved OpenAPI contracts. |
| IV. Design fidelity | Pass. Tokens come from the Figma export. Check Ukrainian text, responsiveness, keyboard operation and visual fidelity. Report accessibility conflicts for human resolution. |
| V. Testability | Pass. Each implementation slice has an applicable finite check and the final gate runs every configured suite. |
| VI. Mock-first | Pass. Use MSW at the HTTP boundary with independently controlled Node tests and build-time exclusion from production. |
| VII. Session and access | Pass. Keep session state ephemeral, use credentialed Fetch, preserve the approved redirects and leave protected-operation authorization with the backend. |
| VIII. Controlled development | Pass. Future tasks run one per iteration with evidence in the progress log. Preserve original docs, notification scripts and SDD infrastructure. |

## Project Structure

### Documentation

- [research.md](research.md) records decisions and source-backed constraints.
- [data-model.md](data-model.md) describes frontend state and fixture relationships.
- [contracts/interfaces.md](contracts/interfaces.md) defines UI, HTTP client and command expectations.
- [quickstart.md](quickstart.md) defines the future setup and validation workflow.
- `tasks.md` belongs to the subsequent task-generation phase.

### Source Code (repository root)

These paths describe the future implementation.

```text
index.html
package.json
package-lock.json
vite.config.js
eslint.config.js
playwright.config.js
src/
├── main.jsx
├── App.jsx
├── auth/          # AuthProvider, session context and useAuth
├── routing/       # AppRouter, RequireAuth, RequireOwner and route definitions
├── layouts/       # PublicLayout and AppLayout
├── components/    # Sidebar, BottomNav and shared UI used by the shell
├── pages/         # Shared route placeholder and NotFound page
├── styles/        # tokens.css and shared base styles
└── api/           # client and dev-only mock bootstrap
tests/
├── unit/
├── component/
├── e2e/
├── visual/
└── fixtures/      # synthetic HTTP outcomes and controlled test inputs
```

Keep component styles alongside components as CSS Modules. Keep the worker asset in a directory served only by the development server. Keep a place for AlertsBell in AppLayout and preserve the endpoint and useApi boundaries for feature consumers. Add concrete modules for those boundaries when needed. Avoid speculative alerts behavior, empty endpoint modules, and duplicate placeholder pages.

## Technical Design

- Compose AuthProvider above AppRouter. Derive Sidebar and BottomNav from the same route metadata and role visibility rules. Keep public routes outside the auth guard, nest both protected groups behind RequireAuth, and add RequireOwner inside AppLayout. Match wildcard URLs outside both guards. Use the original diagrams for ownership and the spec for the clarified fallback and session rules. [Components](../../docs/architecture/frontend_react_components_zapasok.drawio) · [Routes](../../docs/architecture/frontend_routes_zapasok.drawio)
- Import shared tokens and base CSS once from App. Use responsive CSS to switch desktop and mobile navigation. Use one reusable Ukrainian route placeholder, semantic landmarks, usable keyboard focus, and a Ukrainian 404 page. Follow the existing system where no screen reference applies.
- Keep request construction, response handling, and error normalization in the Fetch client. Let the routing/session layer react to unauthorized outcomes through a small injected callback or equivalent boundary. The client stays independent of React Router. Keep business URL definitions and CSRF acquisition out of this feature.
- Enable browser mocking only when the Vite server is serving the application in development and the flag is exactly `true`. Gate the dynamic import with a build-time serve-only condition so even `NODE_ENV=development` or `--mode development` on a build cannot include the bootstrap. Serve the generated MSW asset only in development. Await worker startup before rendering in mock mode and surface startup failures. Node tests own interception setup and teardown. An isolated browser harness uses the same gated worker startup to return a test-owned response through the shared client. Keep that harness and its synthetic handler outside the app entry graph.
- Use development-only, launch-scoped role fixtures and explicit provider inputs for component tests. Keep fixture roles ephemeral. Production bootstrap starts anonymous until the authentication feature supplies live state.

## Verification and Implementation Slices

| Future slice | Evidence at that step |
| --- | --- |
| Runtime, lockfile and runnable Vite shell | `npm ci`, build, bounded dev and preview smoke on loopback |
| Lint and format configuration | Both scripts succeed and fail on a deliberately invalid temporary input during setup validation |
| Vitest and component setup | A real smoke test executes once and succeeds. Add applicable tests with subsequent functionality. |
| Playwright bootstrap | Configure and execute Playwright against test-owned content before introducing user-facing UI. The first shell task captures its own desktop and mobile screenshots in dev and built preview. |
| Tokens and shell styling | Component assertions plus owned Playwright screenshots and measured accessibility for each changed view at both widths. Report any conflicts for human resolution. |
| Route guards, navigation and fallback | Guarded route wiring with browser screenshots of the integrated shell, followed by a separate role navigation and matrix task. Check direct URLs, reloads and both navigation surfaces. |
| HTTP client and controlled HTTP cases | Node fixtures verify credentials, CSRF, errors and bodyless success |
| Browser MSW and role fixture isolation | Test-only browser interception and the development flag matrix. Verify emitted module and worker exclusion plus anonymous behavior in normal flagged and development-override builds. |
| Playwright verification and baselines | Capture candidates outside Playwright output cleanup. Human adoption precedes automated comparison using the same capture settings. Verify approved image hashes stay intact. |
| Combined gate and setup documentation | Enable the combined command, document the entire workflow, then execute it from a clean checkout. |

Within each slice, each future task should name one bounded change, its prerequisite tasks, relevant spec and design references, the observable acceptance check and the exact command available at that point. A fresh session reads the spec, plan, tasks, progress log and relevant guides, completes one task, records the observed results and stops. Run every applicable configured gate at each step. Record unconfigured gates as pending, while a configured check that fails leaves the task incomplete. The completed foundation requires the strict combined gate. See [command contract](contracts/interfaces.md) and [quickstart](quickstart.md).
