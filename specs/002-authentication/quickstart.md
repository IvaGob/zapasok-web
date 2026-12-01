# Quickstart — Authentication validation

Use the repository's pinned Node 24.15.0, npm 11.12.1 and Playwright Chromium from the existing foundation setup. Use the [contributor guide](../../docs/development.md) for local prerequisites. The following is the validation guide for the planned implementation.

```sh
VITE_USE_MOCKS=true VITE_MOCK_ROLE=anonymous npm run dev
npm run test:unit
npm run test:e2e
npm run test:visual
npm run verify
```

Target individual Vitest files or Playwright tests with standard filters while developing. Keep full `npm run verify` for each mature Ralph verification. Use MSW scenario setup and an injected clock for interactive testing. Frontend implementation and verification use the agreed contract and controlled fixtures. Actual Spring Boot implementation, deployment and integration tests are future backend acceptance evidence. Use the backend team’s integration environment separately for the server checks in the [published handoff](../../docs/api/backend-handoff.md#approval-and-backend-acceptance).

## T001 maintainer preflight

The [OpenAPI 3.1.0 publication and approval record](../../docs/api/authentication-approval.json) identify the shared corpus and passing validation evidence, including OpenAPI Generator CLI 7.28.0. Before opening T001 for the final revision, publish the approved decisions and immutable contract and corpus evidence. The tracked read-only verifier checks the exact published paths, revisions or digests, actual frontend/product/backend agreement, and successful validation against those bytes. Run it on the clean committed checkout before opening Ralph, then run it again as `auth-contract-evidence` in the independent task checks. T001's scoped affirmative approval names the published revision and decision record. Ralph verifies and reviews with an empty implementation diff and owns its completion bookkeeping. See the [task preflight and profile recommendations](tasks.md#contract-approval-procedure-and-open-decisions).

## Lifecycle walkthrough

1. Open a protected deep link with pending discovery. Confirm the shell is withheld. Resolve Employee and Owner on separate runs, reload, and verify each retains its allowed route. Resolve anonymous and verify sign-in. Simulate discovery transport and decode failures, then retry.
2. Sign in at each reference width with keyboard and pointer. Test blank username and password, a recovery email used as the login identifier, wrong credentials, surrounding username whitespace and case-insensitive matching as an externally guaranteed behavior, exact password handling, delayed duplicate submit, and server/transport/invalid payload recovery. Exercise protected 401, public 401 and protected 403. Sign out through the accessible «Вийти» action in the desktop Sidebar and mobile header. Check retries, browser Back, refresh and stale response ordering.
3. Request a recovery link for known and unknown synthetic addresses. Compare confirmation, masking, throttling and failure handling. Verify back and login actions, direct confirmation entry, the one-hour/spam guidance, delayed double-submit, a 60-second resend and longer server retry after reload. Confirm failed or throttled requests preserve the prior link and the old password still works. Successful issuance is the durable commit that makes a token current, starts its 60-minute lifetime and atomically supersedes older tokens. The 202 receipt confirms admission only. A post-commit delivery failure never restores an older token.
4. Open recovery links covering locally absent or malformed query values, malformed token values submitted for verification, unknown, expired, used, superseded and temporary outage states. Locally absent/malformed query values render the invalid-link view without calling verification. Token values submitted in a well-formed verification request that are unusable receive 410 `RECOVERY_LINK_UNUSABLE`. Malformed JSON or missing/mistyped fields receive 400 `BAD_REQUEST`. A generic 400 on a client-generated request is a request failure, not an unusable-link result. Test the distinction. Verify no early password form and no token in rendered content. A successful verification displays the approved masked address. Open a valid link and exercise exact confirmation, all validation examples, both visibility toggles and mapped server field errors. Revoke the link between verification and save and verify the form disappears. Test failure and retry without showing success early.
5. Complete a reset and verify the done view, direct-entry fallback and login CTA. The old password fails and the replacement works. All pre-reset sessions lose access on their next check. Deliver stale discovery and protected results after completion and confirm identity remains authoritative. Check logs, browser storage and mock builds for secrets or test fixture leakage.

The proposed session policy uses 30 minutes idle and 12 hours absolute, without remember-me. `expiresAt` is absolute UTC expiry. Server decisions remain authoritative because idle expiry or revocation can end a session sooner. Verify approved expiry/activity rules after backend agreement. Exercise the proposed 429 fallback using both valid conflicting values, one valid value, neither valid, and a malformed 202 receipt. A transport or decode failure never automatically replays a mutation. See the [handoff](contracts/backend-handoff.md#recovery-transactions-and-confidentiality).

## Requirements-to-test traceability

Future tasks should cite the requirement and scenario IDs below in the relevant acceptance descriptions and record actual commands and results in controller evidence. Keep browser tests for behavior at route and service boundaries, component tests for detailed interactions, and unit tests for pure validation and error mapping.

| Requirement | Specification coverage | Planned verification |
|---|---|---|
| FR-001 | US5.1–5.4, SC-004 | Existing router, shell, HTTP and 404 tests; E2E all 39 route/state combinations and both shell viewports. |
| FR-002 | US1.1–1.5, SC-001 | Unit username and exact password vectors. Component error, pending and visibility assertions. E2E keyboard login for both roles and widths. |
| FR-003 | US2.1–2.2, SC-002 | Unit syntax and masking. Component local validation and retry. Integration and E2E known/unknown status, text and timing contract. |
| FR-004 | US2.1, 2.3–2.5, SC-002 | Controlled-clock countdown and resend. E2E reload, longer 429, retries, navigation and direct-entry fallback. Backend throttling parity. |
| FR-005 | US4.1–4.4, SC-002 | Integration token lifecycle, pre-save expiry/use, issuance supersession and failed/rate-limited preservation. E2E invalid and retryable states. |
| FR-006 | US3.1–3.2, 3.4, SC-003, SC-005 | Shared JS/Java vectors. Component feedback, default masking, toggles, field mapping and exact confirmation. Valid-link-only approved hint. |
| FR-007 | US3.3, 3.5, SC-005 | E2E reset, done fallback, old/new passwords, concurrent expiry and multi-session revocation. Backend atomic commit check. |
| FR-008 | US1.3, 1.5, US2.2–2.4, US3.5, US4.3, SC-001 | Component keyboard/pointer duplicates, pending status, leave-view races and retry. Integration HTTP, transport, abort and malformed success responses. |
| FR-009 | US5.1–5.3, SC-004, SC-005 | Provider tests for discovery phases, retry, generation and logout/reset races. Integration scoped 401, forbidden and CSRF refresh. E2E reload and sign-out. Backend cookies and expiry. |
| FR-010 | US5.4, SC-004 | E2E all 39 combinations, role-specific navigation, public access in all session states and Ukrainian 404. |
| FR-011 | SC-005 and security edge cases | E2E DOM, storage and logging scans with synthetic markers. Backend checks authorization, headers, redaction and revocation. |
| FR-012 | SC-003 | Component keyboard, focus and accessibility assertions. Twelve deterministic auth screenshots and human checkpoint alongside mandatory shell comparison. |
| FR-013 | SC-001–SC-005 | Unit mock state, integration HTTP contract and browser lifecycle. Production normal and development-mode override asset/worker/session isolation. |

Some foundation tests currently assert placeholder headings and no registered application handlers. Update those expectations to real views and contract handlers while preserving the original route, no-disclosure, worker ordering, exact query and isolation assertions. For the valid reset URL coverage, seed a valid synthetic token instead of changing the assertion to a nonverified state. Update no-backend preview scenarios to use controlled responses or assert explicit retry on unavailable discovery. Preserve a separate test proving zero production mock sessions and assets under hostile flags, including no backend behavior on public routes.

## Visual evidence and adoption

- Use the foundation’s human-approved Ubuntu 26.04.1 LTS x86_64 environment, pinned Playwright 1.65.1 Chromium revision 1255, DPR 1, headless Chromium, UTC, `uk-UA`, light theme, reduced motion and loaded local Cyrillic Inter. Fix the clock and pause or step the test clock for countdown captures. Capture at 1440×900 and 390×844 with deterministic inputs and role state.
- Use one mixed T014 checkpoint. The Developer implements sign-out and tests, then generates both shell candidates. Ralph independently runs all five nonvisual gates, including unfiltered functional E2E, plus candidate capture and integrity validation. The read-only Reviewer examines the source and candidates before Ralph stops for human approval. The maintainer copies the exact reviewed bytes unstaged and resumes with scoped approval. Ralph runs full mandatory verification and a second read-only review against the adopted bytes before it stops for the human-owned commit. The maintainer records the required markers and hashes, checks T014 only and commits the reviewed source, tests and baselines. Resume validates the commit and evidence. Keep previous baseline bytes in Git history. If adoption fails, restore the pre-adoption baseline bytes and keep the reviewed source and candidate hashes intact before submitting scoped feedback.
- Generate the twelve auth candidates through a distinct opt-in Playwright command, writing ignored files beneath `.sdd/artifacts/`. Record exact environment, viewport, scenario, filename, hashes and repeat-capture stability. In the six authored scenarios use synthetic values or mock state and no live secrets.
- Run required verification throughout implementation with the shell visual gate still active. T027 preliminary verification adds opt-in authentication capture and repeated-capture validation to full `project-verify`. Adoption requires all twelve files and a read-only manifest check alongside full `project-verify`. Human review compares the candidates to the indexed exports, resolves differences and personally copies approved bytes into a separate auth directory under `tests/visual/baselines/`. Use the Ralph v2 `manual_baseline` checkpoint flow in [README-SDD](../../README-SDD.md#human-checkpoints-and-visual-baselines), including evidence markers and hashes.
- After successful human adoption, add the read-only auth comparisons to mandatory `npm run test:visual` and `npm run verify`. Keep missing or mismatched approved images fatal and ensure snapshots are never written during normal verification.
