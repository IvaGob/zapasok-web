# Feature Specification — Frontend Foundation

**Feature Branch**: `master` (current workspace branch)

**Created**: 2026-11-29

**Status**: Draft

**Input**: Establish a runnable, backend-independent frontend foundation for zapasOk with role-aware routing, shared design and HTTP infrastructure, and reproducible development and verification.

## Clarifications

### Session 2026-11-29

- Q: What should an unknown URL display? → A: A Ukrainian-language 404 page styled with the design system. The fallback is outside the 13 documented routes.
- Q: Who can access public authentication routes? → A: Visitors, Employees and Owners can access them regardless of session state.
- Q: Where does successful login lead? → A: The future authentication feature redirects to `/`. Returning to the originally requested URL is outside scope.
- Q: How are controlled sessions handled? → A: Keep development and test sessions isolated from production authentication and keep mock credentials out of localStorage.
- Q: Which API details belong to the foundation? → A: The foundation provides integration infrastructure. Authentication endpoints, CSRF token acquisition, validation error schemas and business API contracts belong to later features.
- Q: Which responsibilities belong to the backend? → A: Forecasting, persistence, authorization and email delivery.
- Q: What guides future screens without Figma references? → A: Follow the existing design system and document any screen-specific assumptions.
- Q: Who approves visual regression baselines? → A: A human must review baselines before approval. Agents must report visual failures and must not update approved baselines merely to make tests pass.
- Q: How should accessibility conflicts with Figma be handled? → A: Report the conflict for human resolution before changing the approved design.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Run the frontend locally (Priority: P1)

As a contributor, I can start the frontend from a clean checkout and inspect the application shell without starting the Spring Boot backend.

**Why this priority**: Future features need a shared starting point that contributors can run independently.

**Independent Test**: Follow the setup documentation with the backend stopped and load the frontend in a browser.

**Acceptance Scenarios**:

1. **Given** a clean checkout and the documented prerequisites, **when** I follow the setup and startup instructions, **then** the frontend loads and displays a Ukrainian-language public placeholder without a backend.
2. **Given** the application shell at desktop and mobile widths, **when** I inspect the layout and shared styles, **then** both views use the reference typography, spacing and colors, and the authenticated shell exposes the appropriate navigation for each viewport.

### User Story 2 - Verify route access by role (Priority: P1)

As a reviewer, I can verify which frontend routes an unauthenticated visitor, Employee, and Owner may access using controlled session states.

**Why this priority**: The shared route policy must support all future screens and preserve Owner inheritance.

**Independent Test**: Open all 13 route patterns directly in each controlled session state, using a sample ID for the product route.

**Acceptance Scenarios**:

1. **Given** there is no session, **when** I open any protected route, **then** I reach `/login`.
2. **Given** an Employee session, **when** I open an Owner-only route, **then** I reach `/` and Owner-only links are absent from desktop and mobile navigation.
3. **Given** an Owner session, **when** I open shared and Owner-only routes, **then** each resolves to its placeholder and the Owner navigation is available.
4. **Given** I open a public route, **when** the shell renders, **then** the public layout loads without a session requirement. A direct link to `/reset-password?token=fixture` resolves to the reset placeholder without disclosing the token.
5. **Given** any of the three session states, **when** I open an unknown URL directly, **then** I see a Ukrainian-language 404 page consistent with the design system.

### User Story 3 - Verify integration without a live service (Priority: P1)

As a frontend contributor, I can exercise shared request handling with controlled HTTP responses and verify that production cannot activate the mock backend.

**Why this priority**: Feature teams need to develop independently while preserving the backend's authority over sessions and authorization.

**Independent Test**: Use test-owned HTTP fixtures to inspect requests and simulate responses, then start the production build with the mock setting enabled and inspect runtime behavior.

**Acceptance Scenarios**:

1. **Given** a controlled cookie-session request and a fixture CSRF rule, **when** the client sends matching and nonmatching requests, **then** the requests include cookie credentials and only the matching request carries the configured CSRF header.
2. **Given** a controlled 401 response, **when** it occurs in a protected context or on a public authentication route, **then** the protected context reaches login and the public route remains usable without a redirect loop.
3. **Given** a production build with the mock flag supplied, **when** it starts, **then** it registers no application mock worker and grants no access using mock session state.
4. **Given** a controlled development or test session, **when** I exercise either role, **then** no mock credentials appear in localStorage and production authentication remains isolated from that session.

### User Story 4 - Reproduce verification and builds (Priority: P2)

As a maintainer, I can run the same verification and production build commands as another contributor from a clean checkout.

**Why this priority**: Future features need an agreed way to check behavior, visual changes, and code quality.

**Independent Test**: Use the documented environment and commands to run each check and serve the resulting build.

**Acceptance Scenarios**:

1. **Given** the documented prerequisites and a clean checkout, **when** I follow the setup and run the verification commands, **then** unit, component, browser, visual, lint and formatting checks complete successfully, and the production build can be served.
2. **Given** the documented screenshot environment, **when** I rerun visual checks against unchanged foundation UI, **then** the desktop and mobile screenshots match their human-reviewed and approved baselines under the documented comparison settings.
3. **Given** a screenshot differs from an approved baseline, **when** the visual check fails, **then** the difference is reported for review and the approved baseline stays intact pending a human decision.

### Edge Cases

- Recheck protected access after a direct page load or reload. Under `/stock/:id`, use a representative ID with no inventory lookup.
- Simulate repeated 401 responses around the login redirect and confirm navigation settles. A 403 response alone does not invalidate the session.
- Exercise requests with no available CSRF token and verify that the client never invents a token value.
- Exercise mock mode with the setting enabled, absent, and explicitly disabled. Verify that the production restriction also holds when the setting is enabled.
- Treat the invalid or expired reset-token view as a future state of `/reset-password`, with a route back to `/forgot-password` when password recovery is implemented.
- Keep mock session state, fixture responses and reset-token query values out of persistent credential storage and logs.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The foundation MUST start from a clean checkout with the documented prerequisites and run without a backend. Public and authenticated layouts MUST render reachable placeholders in the applicable session states.
- **FR-002**: The structure MUST preserve the original component diagram's responsibilities. App owns composition and shared styling. AuthProvider owns frontend session and role state. AppRouter owns route selection. PublicLayout and AppLayout own their respective shells. RequireAuth and RequireOwner enforce route access. Sidebar and BottomNav expose desktop and mobile navigation. AppLayout provides a place for AlertsBell. The structure MUST preserve extension points for useAuth, useApi, a centralized client, an endpoint layer, and shared UI. Business operations shown in the diagram remain future integrations.
- **FR-003**: The foundation MUST register all 13 route patterns in the table below and preserve the reset route's token-query form. Public routes use the public layout and MUST remain directly accessible to visitors, Employees and Owners regardless of session state. Both protected groups use the authenticated layout behind the session guard, with an additional Owner guard for the third group.
- **FR-004**: For every protected route, an unauthenticated visitor MUST land at `/login`. An Employee MUST land at `/` when opening any Owner-only route and see no Owner-only navigation at either viewport. An Owner MUST have access to both protected groups.
- **FR-005**: Shared tokens MUST live in `tokens.css` and be traceable to the Figma design system's palette, Inter typography, 4 px grid, radii and spacing. Foundation UI MUST use applicable shared styles and components, Ukrainian text, semantic controls, keyboard access, a 44 × 44 px minimum target size and at least 4.5:1 text contrast. Desktop and mobile visual baselines MUST cover the foundation shell. If an accessibility requirement conflicts with the supplied Figma design, the conflict MUST be reported for human resolution before changing the approved design.
- **FR-006**: All future backend requests MUST use the centralized HTTP client. The client MUST include cookie credentials and provide consistent handling of HTTP and network failures, including a way to pass approved field-level validation details through to callers. A protected 401 MUST lead to `/login`, while a public authentication route MUST remain usable after a 401. A 403 MUST be distinguishable from a 401. Production session credentials MUST stay out of local storage.
- **FR-007**: The client MUST be able to apply `X-XSRF-TOKEN` when an approved contract requires it, and MUST support verification with test-supplied rules and token values. Production token rules require an approved contract.
- **FR-008**: MSW MUST provide development and test HTTP interception. Development browser mocks MUST require `VITE_USE_MOCKS=true`. Production MUST neither register the mock worker nor accept mock authentication, including when that setting is supplied. Controlled development and test session states MUST remain isolated from production authentication. Mock credentials MUST stay out of localStorage. Tests MAY enable controlled interception through their own setup. UI components MUST consume responses through the shared request path.
- **FR-009**: Foundation tests MUST use synthetic, test-owned responses for applicable success, empty, validation, 401, 403 and server-error cases without defining project API endpoints. Real operations and their mocks MUST follow approved OpenAPI contracts in `docs/api/` when introduced. References to operations in the component diagram do not establish those contracts.
- **FR-010**: The repository MUST support independently runnable unit, component, end-to-end and visual checks using the approved stack. Coverage MUST include shared request behavior, the route and role matrix, role-sensitive navigation, the 404 fallback, and desktop and mobile screenshots. A human MUST review each visual regression baseline before approval. Automated agents MUST report differences and MUST NOT update approved baselines merely to make visual tests pass.
- **FR-011**: The repository MUST provide reproducible development, test, lint, formatting and production build commands. Setup documentation MUST state prerequisites, dependency installation, environment settings, backend-free startup, commands for each check, the screenshot environment and how to serve a local production build. Dependencies beyond the approved stack MUST have a documented requirement.

- **FR-012**: An unmatched URL MUST render a Ukrainian-language 404 page styled with the existing design system for all three session states. The fallback is outside the 13 documented route patterns.

| Route group | Routes | Access |
| --- | --- | --- |
| Public | `/login`, `/forgot-password`, `/forgot-password/sent`, `/reset-password`, `/reset-password/done` | Unauthenticated visitors, Employees and Owners |
| Authenticated | `/`, `/stock`, `/stock/:id`, `/receive`, `/shift` | Employees and Owners |
| Owner only | `/purchase`, `/products`, `/suppliers` | Owners |

### Key Entities

- **Session state** — No session, Employee session or Owner session. Tests control these states to exercise routing and navigation. Production session resolution belongs to the authentication feature.
- **Route classification** — Public, authenticated or Owner-only. Determines layout, access and the expected redirect on denied access.
- **Controlled response** — A development or test input representing an HTTP outcome. It carries no inventory records or production credentials.

### Scope Boundaries

Business implementation remains in later features. This includes sign-in, sign-out, live session lookup, password recovery and email, dashboard and alerts data, inventory and product details, receiving, shift closing, purchase list generation and CSV export, product and supplier administration, and forecasting. The Spring Boot backend owns production authentication, authorization, persistence, forecasting and email delivery. The future authentication feature MUST redirect successful login to `/` as shown in the routing diagram. Returning to the originally requested URL is outside scope. Authentication endpoints, CSRF token acquisition, validation error schemas and business API contracts are outside the foundation scope. The Ralph Loop Controller and existing notification scripts are outside this feature.

### Constraints and Source References

Use the stack in [AGENTS.md](../../AGENTS.md) and the [constitution](../../.specify/memory/constitution.md): React with JavaScript and JSX, Vite, React Router, React Context, Fetch API, CSS Modules and CSS Custom Properties, MSW, Vitest, React Testing Library, Playwright, ESLint and Prettier. These are project constraints. File organization beyond the diagram's boundaries, tool configuration and dependency versions are planning decisions.

- Component ownership and routing follow the original [component diagram](../../docs/architecture/frontend_react_components_zapasok.drawio) and [routes diagram](../../docs/architecture/frontend_routes_zapasok.drawio).
- Future workflows and Owner inheritance follow the original [use-case diagram](../../docs/requirements/use_case_zapasok.drawio).
- Visual requirements follow the [design index](../../docs/design/index.md) and [Figma design system export](<../../docs/design/screens/00_styli_ta_komponenty 1.png>).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A reviewer starting from a clean checkout can follow the setup documentation and load the foundation with zero backend services running. All documented verification and production build commands exit successfully in the documented environment. (FR-001, FR-010, FR-011)
- **SC-002**: All 39 combinations of 13 routes and three session states resolve to the expected placeholder or redirect. Both navigation layouts hide all Owner-only entries from Employees and expose them to Owners. Component ownership matches every foundation responsibility listed in FR-002. A representative unmatched URL renders the Ukrainian-language 404 in all three session states. (FR-002–FR-004, FR-012)
- **SC-003**: At least one human-reviewed and approved baseline per viewport (desktop and mobile) passes under the documented comparison settings. A review of both rendered layouts confirms Ukrainian text, keyboard access and design-system adherence, with any Figma accessibility conflicts recorded for human resolution. (FR-005, FR-010)
- **SC-004**: Controlled checks pass for credential inclusion, matching and nonmatching CSRF rules, absent token handling, protected and public 401 outcomes, and success, empty, validation, forbidden, server and network failures. The foundation introduces zero business endpoint definitions. (FR-006–FR-009)
- **SC-005**: A production build shows zero mock worker registrations and grants zero mock sessions when launched with the mock setting enabled. Development interception is active only when explicitly enabled. Controlled session checks find zero mock credentials in localStorage. (FR-008, FR-011)

## Assumptions

- Placeholder views represent route availability only. A test-owned session state can represent either role without login forms, live session requests or a production role switch.
- Visual checks cover the foundation shell using the supplied design system. Desktop designs for product details, receiving and shift closing, and both viewport designs for product and supplier administration, are absent from the index. Future features MUST use the existing design system where Figma references are missing and document screen-specific assumptions in their respective specs.
- Approved business and authentication contracts are dependencies for later live integration.

### Unresolved Requirements for Later Features

- Authentication integration requires approved session discovery, login and logout contracts, including session expiry behavior and how authentication state is restored. The component diagram's example endpoint is not an approved contract.
- CSRF integration requires the approved token source, acquisition and refresh behavior, applicable requests, and missing or invalid token behavior. The shared client can demonstrate header support using fixtures in the meantime.
- Validation error payloads, business endpoint schemas, and alerts data must be defined by the corresponding feature contracts. Password recovery must define reset-token validity and its lifecycle before implementing the invalid-link view.
