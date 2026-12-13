# Phase 0 decisions

Evidence reviewed on 2026-12-13. [API.md](../../API.md) describes the unchanged backend. [API-DIFFERENCES.md](../../API-DIFFERENCES.md) remains useful for security gaps. Its placeholder claim is obsolete given Features 003–009. No ambiguity required further backend inspection. No live observations or new approvals.

| Decision | Evidence and rationale | Alternative considered |
| --- | --- | --- |
| Configure Vite only | Feature 001 and vite.config.js already isolate dev middleware and build tests. .env.example defines both flags and .gitignore excludes local overrides. Read BACKEND_TARGET with Vite loadEnv on the server, honoring process overrides. | Browser base URLs change cookie and origin semantics. |
| Separate modes before rendering | src/main.jsx awaits MSW only on mock startup. src/api/mocks/browser.js bypasses unmatched calls. Disable forwarding entirely in mock mode and guard stale controllers in live development. | A flag alone cannot detach an existing controller. Broad unregister would disrupt unrelated workers. |
| Retain session and proof handling | Feature 002 research, docs/api/backend-handoff.md and src/auth/AuthProvider.jsx establish session generations, cancellation and server authority. All seven documented auth operations align at summary level. | A client timer or local case folding cannot repair server policy. |
| Validate shared responses before use | Features 003–006 research supports one Today snapshot and shared Stock reads for receipt and shift. src/api/todayEndpoints.js accepts optional recommendation fields. A compliant mock omission test alone cannot prove rejection of an unsafe payload. | Hiding fields or recomputing inventory would conceal contract failures. |
| Keep Owner operations in existing adapters | Features 007–009 research documents separately calculated CSV, shared product reads and the active supplier lookup. Compare CSV on stable data. | Browser CSV generation or duplicate live stores would diverge. |
| Separate controlled and live evidence | playwright.config.js already launches mock, disabled and production variants. Extend deterministic coverage with loopback listeners and keep real smoke outside discovery. | Depending on accounts or a sibling checkout would make Ralph retries inconclusive. |

The [finding register](contracts/integration.md) carries all unresolved external decisions. None requires guessing a backend value to plan frontend verification.
