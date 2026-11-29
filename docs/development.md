# Frontend development

Run commands from the repository root. The examples use a POSIX shell and
the HTTP smoke check uses curl. The frontend foundation runs with the
Spring Boot backend stopped.

## Setup

1. Use Node.js 24.15.0 from `.nvmrc` and its bundled npm 11.12.1. With nvm,
   run `nvm install` and `nvm use`. Check the active toolchain with
   `node --version` and `npm --version`.
2. Run `npm ci` to install the versions in the committed `package-lock.json`.
   Use `npm ls --depth=0` to inspect the installed direct dependencies.
3. For browser checks, use a host with the Chromium system libraries installed.
   On Ubuntu, have an administrator provision them with
   `npm exec -- playwright install-deps chromium` if needed. Then run
   `npm exec -- playwright install chromium` as your regular user to install
   the browser matched to the locked Playwright version. Browser setup is
   separate from verification.

## Run without a backend

Start the development server with `npm run dev` and open the URL Vite prints.
Open `/login` for the Ukrainian public placeholder. The default anonymous
session redirects protected routes such as `/stock` to `/login`.

Use shell variables for a single launch, or copy [.env.example](../.env.example)
to `.env.local` and edit the values for repeated launches. Restart Vite after
changing the settings.

| Setting | Behavior |
| --- | --- |
| `VITE_USE_MOCKS` | The exact value `true` enables MSW browser interception when Vite is serving in development mode. An unset or disabled flag leaves interception off. |
| `VITE_MOCK_ROLE` | With mocks enabled, select `anonymous`, `employee`, or `owner`. Unset and unrecognized values resolve to anonymous. The role lasts for the launch and is held in memory. |

```sh
VITE_USE_MOCKS=true VITE_MOCK_ROLE=anonymous npm run dev
VITE_USE_MOCKS=true VITE_MOCK_ROLE=employee npm run dev
VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run dev
```

Run one launch at a time. Both authenticated roles can open `/stock`. Opening
`/purchase` as an Employee redirects to `/`. As an Owner, it opens the
purchase placeholder. Production builds start anonymous and exclude the
development mock worker and fixture roles even when the mock settings are supplied.

## Verify

After Chromium setup, run the locked install and combined check.

```sh
npm ci && npm run verify
```

Stop local dev and preview servers first. Playwright starts and stops its own
servers on loopback ports 4173–4174 and 5173–5177. Each browser invocation can
replace `test-results/` and `playwright-report/`. Copy both directories to a
unique evidence directory before running another browser check if you need to
retain screenshots or diagnostics. To retain the functional report separately
from the combined command's final visual report, run the functional check on
its own and archive its output.

| Command | Result |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Build deployable static assets in `dist/`. |
| `npm run preview` | Serve the completed build locally. |
| `npm run lint` | Check JavaScript and JSX with ESLint and fail on warnings or errors. |
| `npm run format:check` | Check formatting with Prettier. |
| `npm run test:unit` | Run Vitest unit and component suites once. |
| `npm run test:e2e` | Run functional Playwright projects, including production mock isolation. |
| `npm run test:visual` | Compare both screenshots with the approved baselines using `--update-snapshots=none`. Missing or mismatched images fail the check. |
| `npm run test:visual:candidates` | Explicitly capture images for human review in `.visual-candidates/`. |
| `npm run verify` | Run lint, formatting, unit and component tests, build, functional browser tests, then visual comparison. Stop at the first failure. Candidate capture is a separate command. |

## Preview and static hosting

Run `npm run build`, then `npm run preview`. In the preview browser, open
`/forgot-password/sent` directly, check that `/stock` redirects to `/login`,
and open an unknown path to see the Ukrainian 404. Use preview for local
validation. For deployment, serve `dist/` on a static host. Serve existing
assets at their own URLs and configure document requests for client-side paths
to fall back to `index.html` so that direct links and reloads reach React
Router, which also renders the application's unknown-route page.

For a bounded HTTP smoke check, start each of the following in its own terminal,
one at a time. Stop each server with Ctrl-C after its check.

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

For dev, run the following and repeat using port `4173` for preview. Fetch the
entry script path from the HTML with the second curl command and confirm the
response is JavaScript. Replace the sample script path with the one in the
response, including the hashed asset path for preview.

```sh
curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-max-time 10 --max-time 3 http://127.0.0.1:5173/
curl --fail --silent --show-error --max-time 3 http://127.0.0.1:5173/src/main.jsx
```

## Visual checks and baseline approval

Use Ubuntu 26.04.1 LTS x86_64, Node.js 24.15.0, npm 11.12.1 and
Playwright 1.65.1 with its headless Chromium 159.0.8154.6 (revision 1255).
Candidate capture and comparison share the Owner fixture at
`http://127.0.0.1:5176/` and the same viewport-only PNG settings.

- Desktop is 1440 × 900 CSS pixels and mobile is 390 × 844 CSS pixels, both at DPR 1.
- Locale is `uk-UA`, time zone is UTC, and the clock is fixed at
  `2026-11-29T12:00:00.000Z`.
- The light theme and reduced motion are enabled. Capture waits for the bundled
  Cyrillic Inter font, disables animations, and hides the caret.
- Comparison uses a threshold of zero and allows zero differing pixels.

For an intentional visual change, run `npm run test:visual:candidates` and
retain `.visual-candidates/shell-desktop.png` and
`.visual-candidates/shell-mobile.png`, their SHA-256 hashes, and the exact
capture environment from the test report. The human maintainer reviews both
images against the [design references](design/index.md) and checks keyboard
access and Ukrainian text. Record any design or accessibility conflict for
human resolution before adoption.

Only the human maintainer may adopt or replace approved images under
`tests/visual/baselines/`. Record the approval, environment and exact image
hashes in the [feature progress log](../specs/001-frontend-foundation/progress.md),
confirm the adopted images match the approved candidates, then run
`npm run test:visual`. On a missing image or mismatch, retain the approved
files and archive the Playwright diagnostics for review.
