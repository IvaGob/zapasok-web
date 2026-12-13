# Feature Specification: Final Integration and Live Backend Support

**Feature Branch** `010-final-integration`  
**Created** 2026-12-13  
**Status** Approved for frontend integration readiness

**Maintainer decision · 2026-12-13** The maintainer approved this specification, the plan, the five tasks and the integration strategy. Approval covers configurable live support, controlled testing, compatibility adjustments within approved contract semantics, opt-in live checks under the documented safeguards and recording unresolved discrepancies. Backend agreement and complete live acceptance remain pending. Conflicting contract changes and backend repository edits are outside this approval.
**Input** Enable the completed zapasOk frontend to use a configured Spring Boot service while preserving independent mock development and testing.

## Maintainer decision on CSRF retries

Preserve the [Feature 002 authentication policy](../../docs/api/backend-handoff.md) and its regression tests. Only an explicitly covered authentication operation may retry automatically, exactly once, after a validated 403 `CSRF_REJECTED` that guarantees the original operation never executed. Acquire fresh CSRF proof in the same session before retrying. Stop if the session changes, renewal fails or the retry is rejected. If non-execution cannot be guaranteed, do not retry and record the contract discrepancy under R1.

Never automatically retry business mutations from Features 003–009, generic 403 responses, timeouts, transport or server failures, malformed success responses or uncertain outcomes.

## User Scenarios & Testing

### User Story 1 - Choose the data source safely (Priority: P1)

A maintainer can run the same application offline with fixtures or connect it to a designated backend without editing source files.

**Independent test** Start in mock mode without a backend, switch to live against two distinguishable test destinations in turn, then switch back on the same browser origin. Inspect network traffic and the production build.

**Acceptance scenarios**

1. **Given** mocks are explicitly enabled in development, **when** either role signs in and changes inventory, **then** related screens reflect shared fixture state and no request reaches a real backend.
2. **Given** live mode, **when** the configured destination changes and the server restarts, **then** only the selected service receives API calls, including downloads. No mock worker intercepts calls or supplies identity.
3. **Given** a production build even with mock flags set, **when** served over HTTPS, **then** direct page loads work and mock authentication, fixtures, workers and handlers are unavailable.

### User Story 2 - Use a real account securely (Priority: P1)

Employees and Owners can sign in, reload, recover access and end a session using provisioned accounts.

**Independent test** Exercise both roles, a rejected login, an expired session and a disposable account with a controlled recovery inbox. Inspect cookie attributes and request sequence without saving secrets.

**Acceptance scenarios**

1. **Given** valid credentials, **when** login rotates the session, **then** reload restores the same identity and the next write uses fresh proof. Invalid credentials leave the user on login.
2. **Given** a recovery request, **when** an address is known or unknown, **then** acceptance does not reveal account existence. Verification shows a masked hint. Reset consumes a valid link and rejects reused, superseded or expired links.
3. **Given** logout or server expiry, **when** a protected page is revisited, **then** access requires login and public routes remain usable. Failed logout never claims confirmed invalidation.

### User Story 3 - Complete shared inventory work (Priority: P1)

Both roles can review Today, find stock, inspect batches and movements, receive stock and close shifts without exposing restricted information.

**Independent test** Use isolated inventory with known recommendations. Compare both roles' raw responses and reload affected screens after each permitted write.

**Acceptance scenarios**

1. **Given** matching products, **when** a user searches or filters and opens details, **then** list counts, details and dashboard metrics reflect server results, including empty states.
2. **Given** valid receipt and shift entries, **when** submitted once, **then** each yields one confirmed outcome and subsequent reads reflect persisted changes. Rejected entries show actionable errors without false success.
3. **Given** an Employee, **when** shared data is returned, **then** no restricted purchase information reaches the browser. Any disclosure blocks secure live acceptance even if invisible on screen.

### User Story 4 - Perform Owner workflows (Priority: P1)

Owners can download recommendations and maintain products and suppliers. Employees retain ordinary inventory access.

**Independent test** With isolated records, exercise both roles against the same resources, including direct requests with valid session and write proof.

**Acceptance scenarios**

1. **Given** an Owner, **when** opening purchasing and exporting, **then** supplier groups and the UTF-8 CSV reflect the same unchanged server data. An error response never becomes a download.
2. **Given** an Owner, **when** creating, editing and archiving records, **then** refreshed lists and supplier choices reflect accepted changes. Archiving a supplier with active products reports conflict and preserves the supplier.
3. **Given** an Employee, **when** visiting an Owner page, **then** navigation hides it and direct visits return home. The server independently denies restricted reads, exports and writes.

### User Story 5 - Decide what can ship (Priority: P2)

A maintainer can repeat setup and distinguish verified workflows from unresolved backend dependencies.

**Independent test** Follow the guide from a clean checkout with and without a reachable test backend and review the resulting evidence.

**Acceptance scenarios**

1. **Given** an isolated service, **when** checks run, **then** supported scenarios produce role-specific evidence and every gap has an explicit disposition.
2. **Given** missing prerequisites, **when** frontend checks pass, **then** the report identifies affected live scenarios and prevents a claim of complete integration.

### Edge Cases

- A previous mock worker or open tab must not contaminate a live session. Verify switching after reload and document any required restart or tab closure.
- Invalid targets, unavailable services, HTML returned for API paths, malformed success bodies and unexpected roles must yield clear failures without substitute data.
- A missing proof prevents dispatch. Only the [approved authentication exception](#maintainer-decision-on-csrf-retries) permits automatic resubmission. An uncertain result requires checking server state before another attempt.
- A role change or expired session must not leave previous Owner data visible. A denial caused by invalid proof cannot establish that role enforcement works.

## Requirements

### Functional Requirements

- **FR-001** Retain relative same-origin `/api` requests. Provide a configurable live development proxy with documented local target `http://localhost:8080`. Supply a secret-free `.env.example` documenting target, defaults, restart behavior, `VITE_USE_MOCKS=true` for development mocks, false or absent for live, and mock-only `VITE_MOCK_ROLE`. Reject malformed configuration safely.
- **FR-002** Preserve one client, endpoint adapters, AuthProvider, routes, components and workflows. Keep MSW, mock login, shared inventory and supplier fixtures and existing tests functional. Never start MSW in live mode, fall back to fixtures on failure or expose mock facilities in production.
- **FR-003** Follow [API.md](../../API.md) with credentialed requests. Obtain proof from GET `/api/auth/csrf` in the same session and send `X-XSRF-TOKEN` on every POST, PUT and DELETE including public calls. POST username and unchanged password to `/api/auth/login`, retain rotated cookies, discard stale proof and reacquire before further writes. Discover via GET `/api/auth/me`. Validate the 200 JSON account, exact role, UTC expiry and no-store policy. POST logout expects 204. Never persist credentials in browser storage.
- **FR-004** Support POST under `/api/auth/recovery/` for requests (202 and cooldown), verify (200 and masked hint) and reset (204 with token and matching password fields submitted). Respect retry timing, invalidate obsolete proof after reset and reconcile session state. Preserve approved expiry, revocation and recovery guarantees.
- **FR-005** Distinguish invalid login, session-required 401, permission denial and CSRF rejection. Maintain protected redirects to login without public loops. Preserve Ukrainian errors, field validation and strict response checks for status, media type, required headers, payload and problem codes. Apply the [maintainer decision on CSRF retries](#maintainer-decision-on-csrf-retries) as the sole automatic retry exception.
- **FR-006** Compare each operation below and authentication against [frontend contracts](../../docs/api/) and the two integration references. Record parameters, bodies, permissions, statuses, response and error differences. Permit only validated, lossless representation adjustments within approved semantics. Obtain human resolution and contract approval before implementing conflicting or unapproved behavior. Never fabricate missing values, infer approval from matching paths or move calculations, validation authority, forecasting or persistence into the browser.

| Workflow | Operations | Required evidence |
| --- | --- | --- |
| Today | GET /api/today | Totals, alerts, chart and role-specific recommendations |
| Stock | GET /api/products and /api/products/{id} | Search, category, counts, detail, batches, movements and missing record |
| Receiving | POST /api/receipts | Product, quantity, dates, 201 identifiers and updated metrics |
| Shift closing | POST /api/shift-close | Used and spoiled quantities, 200 operator, timestamp and counts |
| Purchase | GET /api/purchase and /api/purchase/csv | Owner groups, empty result, valid attachment and denial |
| Products | POST /api/products, PUT and DELETE /api/products/{id} | Supplier association, 201 creation, 200 update, 204 archive and validation |
| Suppliers | GET and POST /api/suppliers, PUT and DELETE /api/suppliers/{id} | Active items, 201 creation, 200 update, 204 archive and 409 conflict |

- **FR-007** Enforce existing frontend role boundaries and verify independent server restrictions. Employee responses must omit restricted purchasing fields including `purchaseBanner` and `recommendedOrderQuantity` at every depth. Reject and report unsafe responses. Client filtering cannot remedy disclosure.
- **FR-008** Maintain a discrepancy record based on [API-DIFFERENCES.md](../../API-DIFFERENCES.md). Include method and endpoint, expected and actual behavior, evidence source, impact, required change, responsible party and reproduction steps where available. Distinguish documented differences from unknown runtime behavior. Use the following classifications.

| Classification | Initial finding and required action |
| --- | --- |
| Frontend compatibility adjustment | Development has no API proxy. Route relative calls to the selected service and verify destinations. |
| Backend configuration requirement | Inspect production login cookie over HTTPS. Configure `__Host-zapasok-session`, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain or persistent lifetime. Default configurable cookie settings alone do not establish compliance. Configure frontend recovery origin and delivery. |
| Backend code change required | Login and /me report a 12-hour deadline without absolute enforcement. Test continued activity past expiry and idle behavior. Require server cutoff and approved 30-minute idle refresh rules to prevent extended access. |
| Backend code change required | Recovery reset documents only same-account requesting-session invalidation. Test two sessions plus an unrelated account. Require atomic token consumption, password change and revocation of every affected session to prevent retained access. |
| Backend code change required | Login trims and lowercases. Test provisioned Unicode case variants. Require approved whitespace and full case folding and username provisioning rules to prevent inconsistent lookup. Preserve submitted casing. |
| Backend team agreement required | Business schemas remain provisional. Confirm all operations above, especially Employee omissions on Today and shared stock reads. Require server correction for any confirmed disclosure. |
| Runtime verification required | Check actual headers, shapes, permissions, recovery issuance and supersession, token and hint formats, input limits, logout errors, 413/429/503 handling and matching retry values. Escalate undocumented guarantees for agreement where tests cannot establish them. |

- **FR-009** Provide focused opt-in live smoke checks. Run supported scenarios when available with provisioned accounts, controlled email and disposable nonproduction data. Require confirmed isolation before mutations, including resets and cleanup. Never modify production data. Redact secrets and personal data from evidence.
- **FR-010** Document dependency installation, mock and live startup, URL selection, backend prerequisites, build and deployment, checks and unresolved issues. Describe same-origin HTTPS hosting with API forwarding preserving cookies, headers and statuses, page deep-link fallback excluding API paths, and no-referrer and no-store protection for reset links.
- **FR-011** Plan exactly five implementation tasks, one per story in order. Use Ralph's existing staged profile with targeted checks, broader integration checks and final full `npm run verify` including existing regressions. Verify production isolation even with mock flags enabled. Keep live evidence separate from repeatable frontend checks. Record environment, role, expected and observed outcome and passed, failed, blocked or unverified status with reasons per scenario.

### Key Entities

- **Environment selection** identifies the mode and intended backend destination for a run.
- **Session** binds an account and role to server-controlled expiry and current request proof.
- **Integration finding** links an operation and role to evidence, impact, classification and resolution needed.

## Success Criteria

### Measurable Outcomes

- **SC-001** A maintainer following the guide switches between mock and two live test destinations without source edits. Zero requests reach an unintended destination and zero live failures return fixtures.
- **SC-002** Frontend readiness requires all mandatory frontend checks passing, unchanged approved visual baselines and zero accessible production mock facilities.
- **SC-003** All eight workflow areas, including authentication, have recorded outcomes for every applicable role. Every unresolved issue identifies the action needed to unblock it.
- **SC-004** Complete live acceptance requires passing evidence for every required scenario, confirmed contract agreement, zero restricted Employee disclosures, zero duplicate executions or unauthorized resubmissions and zero unresolved security gaps. Blocked or unverified scenarios cannot count as passes.

## Assumptions

Features 001–009 are complete. The placeholder statement in the older differences report is obsolete. The updated backend reference describes documented behavior, while approved frontend policies remain binding. Backend schema links outside this checkout and missing runtime evidence do not establish agreement. Use focused source inspection only to resolve ambiguity.

Backend changes and approvals belong to the backend team and relevant human maintainers. Registration, redesign, unrelated refactoring, new dependencies without justification, controller changes, new manifests and creating or replacing visual baselines are outside scope.
