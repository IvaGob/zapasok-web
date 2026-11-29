# Planning Research — Frontend Foundation

## Runtime and dependency compatibility

**Decision** — Use Node 24.15.0 LTS and its bundled npm 11.12.1 for the reference environment. The following exact versions are the initial resolution targets. Bootstrap will validate the complete tree with a clean `npm ci`, inspect dependency resolution, and execute the gates. This plan checked public registry metadata and did not install or execute the packages. [Node LTS release](https://nodejs.org/en/blog/release/v24.15.0/) · [Bundled npm](https://nodejs.org/en/download/archive/v24.15.0)

| Package | Pin | Role or published compatibility |
| --- | --- | --- |
| `react`, `react-dom` | 19.3.1 each | Matching release pair |
| `vite`, `@vitejs/plugin-react` | 8.4.0, 6.3.0 | Official JSX integration, plugin peer accepts Vite 8 |
| `react-router` | 8.5.3 | Declarative routing, React and React DOM ≥19.2.7 |
| `msw` | 3.0.8 | Browser and Node interception, Node ≥22.12 |
| `vitest` | 5.1.2 | Accepts Vite 8 and Node 24 |
| `@testing-library/react`, `@testing-library/dom` | 16.3.3, 10.4.2 | React 19 and DOM Testing Library 10 pair |
| `jsdom` | 31.0.1 | Component DOM environment, Node 24.15 satisfies its engine |
| `@playwright/test` | 1.65.1 | Browser and screenshot runner, Node ≥20 |
| `eslint`, `@eslint/js`, `eslint-plugin-react-hooks` | 10.16.0, 10.0.1, 7.1.1 | JS recommended flat config and hook rules, both add-ons accept ESLint 10 |
| `prettier` | 3.10.1 | Formatting check |
| `@fontsource-variable/inter` | 5.3.0 | Bundled Inter with Latin and Cyrillic coverage, deterministic offline font loading |

**Rationale** — Commit an npm lockfile and exact direct pins. The supporting packages provide JSX transforms, a DOM for tests, hook rules, and a licensed local Inter font required by the design and visual reproducibility. Verify the Inter asset's Cyrillic subset in the rendered app. Resolve peer conflicts through compatible stable versions if the bootstrap reveals one and record any version changes. Optional peers are added only when a concrete requirement needs them. [Registry](https://registry.npmjs.org/) · [Vite guide](https://vite.dev/guide/) · [ESLint requirements](https://eslint.org/docs/latest/use/getting-started) · [Inter](https://fontsource.org/fonts/inter/about)

**Alternatives considered** — Browser-only component tests and externally hosted fonts. A lightweight DOM runner supports fast local checks, and a bundled font keeps the browser tests independent of external font delivery.

## Router and integration

**Decision** — Use declarative BrowserRouter and nested outlets. Use native Fetch at a single boundary and split MSW browser bootstrap from Node test lifecycle.

**Rationale** — Route nesting mirrors the diagrams. Fetch resolves on HTTP status failures, so the client must branch on status independently of transport failures. Development MSW starts only before render under the serve/DEV/flag gate. Vite derives DEV from NODE_ENV and ordinarily copies public assets into builds, so both code and worker assets need explicit build exclusion. [React Router modes](https://reactrouter.com/start/modes) · [Fetch standard](https://fetch.spec.whatwg.org/) · [Vite modes](https://vite.dev/guide/env-and-mode#node-env-and-modes) · [Public directory](https://vite.dev/config/shared-options.html#publicdir) · [MSW browser](https://mswjs.io/guides/integrations/browser) · [MSW Node](https://mswjs.io/guides/integrations/node)

**Alternatives considered** — Router loaders, fetch wrappers with their own cache, and hard-coded component mock responses. The diagrams and foundation scope only require declarative routing and a shared transport with HTTP interception.

## Visual system

**Decision** — Define CSS custom properties in `tokens.css` directly from the [design export](<../../docs/design/screens/00_styli_ta_komponenty 1.png>). Use CSS Modules for component styles.

| Token group | Figma values |
| --- | --- |
| Brand and neutrals | Primary `#2F5D50`, primary soft `#E4EEEA`, ink `#1F1B16`, muted `#6F675E`, background `#F7F5F1`, border `#E7E2DA` |
| Status | Danger `#B3261E` and `#FBE9E7`, warning `#9A5B00` and `#FFF1D6`, success `#2E7D4F` and `#E6F4EA` |
| Inter typography | Desktop title 30 bold, mobile title 26 bold, section 17 bold, list label 15.5 semibold, body 15 regular, helper 13.5 regular, column label 11.5 semibold with 0.5 px tracking |
| Spacing and radii | 4 px grid, 20 px mobile and 40 px desktop gutters, 14 px cards, 10 px buttons/fields, 11 px pill badges |
| Accessibility | 44 × 44 px minimum target, at least 4.5:1 text contrast |

**Rationale** — Document provisional layout choices for the shell. Start with a 768 px navigation breakpoint, a 390 × 844 mobile viewport and 1440 × 900 desktop viewport. The export gives no breakpoint or 404 composition. Reuse the typography, spacing and color system for a simple 404 view. Report conflicts with the supplied design before changing it.

**Alternatives considered** — A CSS framework and screenshot baselines generated on each contributor workstation. Native CSS covers the shell and a canonical browser environment limits false differences.

## Repeatable verification

**Decision** — Use `vitest run` and Playwright with separate functional and visual collections, snapshot updates explicitly disabled in verification, and finite test and server timeouts. Use lockfile-matched Chromium, a documented Ubuntu 26.04.1 x64 reference environment, fixed viewport/DPR (1), Ukrainian locale (`uk-UA`), UTC time zone and fixed fixture clock, light color scheme, loaded local fonts and deterministic fixtures. For initial Playwright setup on Ubuntu 26.04.1 x64, provision system libraries using `npm exec -- playwright install-deps chromium` with administrator permission as needed, then install Chromium using `npm exec -- playwright install chromium`. Provisioning is environment setup outside verification. Verify the Playwright runner against test-owned content before the first rendered application shell. Capture desktop and mobile attachments for every UI change in the same task, including the first shell. Use owned Playwright servers for computed styles, font checks and screenshots. Share capture settings, URLs, fixtures and targets between candidate and comparison runs. Keep review candidates in `.visual-candidates/`, outside Playwright output cleanup, and record the exact run environment and candidate hashes before human review.

**Rationale** — The Python controller can rely on finite exit codes. Playwright screenshot differences can come from host configuration, and default update policy can create missing snapshots. Explicit read-only policy and human review preserve the intended baseline. [Vitest CLI](https://vitest.dev/guide/cli#vitest-run) · [Playwright screenshots](https://playwright.dev/docs/test-snapshots) · [Snapshot update option](https://playwright.dev/docs/api/class-testconfig#test-config-update-snapshots) · [Web server lifecycle](https://playwright.dev/docs/test-webserver)

**Alternatives considered** — Watch commands, reuse of a running server, and automatic snapshot updates. Owned servers and terminating, read-only checks produce usable results in automated iterations.
