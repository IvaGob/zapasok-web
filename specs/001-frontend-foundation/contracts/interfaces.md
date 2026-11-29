# Foundation Interface Contracts

## UI and navigation

The [spec route table](../spec.md#functional-requirements) defines 13 route patterns; the 404 is a separate fallback. Anonymous visitors reach `/login` from a protected route. Employees opening Owner-only routes reach `/`. Navigation exposes only allowed items at each viewport. Public routes are reachable across all session states. Unknown URLs show a Ukrainian 404 across those states. The reset query is accepted without interpretation or disclosure. Static hosting serves the SPA entry for document navigation to client-side paths.

## HTTP client

- Accept a caller-supplied URL and Fetch request options. Send `credentials: 'include'` on backend requests. Keep caller headers except where the client applies an authoritative security option.
- The client owns `X-XSRF-TOKEN`. Normalize headers and remove any caller-supplied copy case-insensitively, then set the header only when the supplied applicability rule matches and the provider yields a value. Until an approved contract exists, production has no token acquisition rule. Limit credentialed and CSRF-bearing requests to intended API destinations when live integration is introduced.
- Return successful data and handle empty/bodyless success. Distinguish unsuccessful HTTP status, transport failure, malformed expected payload and cancellation. Retain HTTP status and support an optional field validation mapper. Test the mapper with a synthetic payload.
- Signal 401 to the session/routing boundary. A protected 401 clears controlled session state where applicable and reaches login. Repeated 401s on public routes leave the public view usable. A 403 keeps session state intact.
- Use synthetic request matches owned by the test suite to verify these behaviors. Future business and auth operations require approved OpenAPI contracts.

## npm commands

| Invocation | Expected behavior |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Produce deployable static assets. |
| `npm run preview` | Serve the completed build locally. |
| `npm run test:unit` | Run unit and component suites once via `vitest run`. |
| `npm run test:e2e` | Run only Playwright functional projects including production mock isolation. |
| `npm run test:visual:candidates` | Explicitly capture candidate images to `.visual-candidates/` for human review. Outside ordinary verification. |
| `npm run test:visual` | Run only visual projects with `--update-snapshots=none`. Fail on missing or mismatched baselines. |
| `npm run lint` | Check app and test code with ESLint. Fail on errors or warnings. |
| `npm run format:check` | Check app, test and package/config formatting with Prettier check mode. |
| `npm run verify` | Run lint, format check, unit/component tests, build, functional browser tests and visual tests in that order. Stop on the first nonzero result. |

Limit tooling globs to foundation-owned files and exclude generated worker code, build outputs and test artifacts. Verification commands never watch, prompt or write baselines. Developer server and preview are long-running entry points. Automated browser checks own and stop their servers, use loopback and strict ports, avoid server reuse, and bound startup and test duration. Standalone E2E produces separate normal flagged and development-override builds for the isolation scenario. Assert absence of mock modules and worker assets in both builds and anonymous behavior in isolated previews. Candidate capture and comparison share one capture helper. Human adoption is the only path to writing approved images.
