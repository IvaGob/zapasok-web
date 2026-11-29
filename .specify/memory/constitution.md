<!--
Sync Impact Report
Version change: unversioned scaffold → 1.0.0 (initial constitution)
Modified principles: none previously defined
Added principles: I–VIII under Core Principles
Added sections: Project Constraints, Quality Gates, and Governance rules
Removed sections: none
Follow-up TODOs: none
-->

# zapasOk Constitution

## Core Principles

### I. Specification-First Development

Each feature MUST have an approved specification with requirements and testable acceptance
criteria, an implementation plan, and an approved task list before implementation begins.
Tasks MUST trace to the approved feature scope. Agents MUST document unresolved ambiguity or
conflicting sources and obtain human clarification before implementing the affected work.

### II. Architecture Compliance

The frontend MUST follow the React component and routing diagrams in `docs/architecture/`.
It MUST preserve the responsibilities of the authentication provider, router, layouts, route
guards, navigation, alerts, hooks, centralized API client, endpoint layer, and shared UI
components. Architectural deviations MUST include a documented rationale and receive human
approval before implementation.

### III. API Contract-First Development

Work that depends on backend communication MUST start with an approved OpenAPI contract in
`docs/api/`. Each operation MUST specify its HTTP method and path, applicable parameters and
request body, response bodies, status codes, validation errors, and authentication and
authorization requirements. All backend requests MUST use the centralized API client and
conform to the approved contract. The independently developed Spring Boot backend owns
production authentication, forecasting, persistence, and email delivery.

### IV. Design Fidelity and Responsiveness

The supplied Figma exports indexed in `docs/design/index.md` are the primary visual reference.
UI work MUST consult the design system and relevant screen references and support desktop and
mobile layouts. Implementations MUST reuse applicable shared components and centralize shared
design tokens in `tokens.css`. Where a screen or viewport reference is missing, the UI MUST
follow the approved design system and document the assumptions. Interface text MUST be in
Ukrainian. Forms MUST use semantic HTML and accessible controls.

### V. Testable and Maintainable Implementation

New functionality MUST be independently testable and covered by tests of user-visible
behavior. Implementations MUST favor simple, readable solutions and reuse existing logic where
it fits. Added abstractions and dependencies MUST serve a documented requirement. Existing
tests MUST retain their intended coverage. A task MUST pass all applicable quality gates
before it is marked complete.

### VI. Mock-First Integration

Implemented frontend flows MUST be exercisable in development without a running backend.
Mock Service Worker MUST provide development and test responses at the HTTP boundary.
Development mocks MUST be enabled through `VITE_USE_MOCKS=true`. Handlers MUST conform to
approved OpenAPI contracts and cover applicable success, empty, validation, unauthorized,
forbidden, and server-error cases. Production deployments MUST disable mock authentication.

### VII. Security and Role-Based Access

Authentication, session handling, and CSRF protection MUST follow approved contracts. The
centralized client MUST use `credentials: "include"` for cookie-based sessions, apply
`X-XSRF-TOKEN` according to the approved CSRF contract, and handle HTTP 401 consistently
without redirect loops on public authentication routes. Production session credentials MUST
stay out of local storage. Secrets and session tokens MUST be protected from disclosure.

Owners MUST inherit employee functionality. Unauthenticated access to protected routes MUST
redirect to `/login`. Employees attempting to access owner-only routes MUST be redirected to
`/`, and owner-only navigation MUST be hidden from them. The backend MUST enforce authorization
for protected operations independently of frontend route guards.

### VIII. Controlled Agentic Development

Each automated implementation iteration MUST address one logical incomplete task. The agent
MUST review the approved specification, plan, task list, progress log, and relevant code,
then implement and validate the selected task, record the outcome in the progress log, and end
the iteration. Agents MUST obtain explicit human approval before changing approved
requirements, architecture, API contracts, or other original project documentation. Agents
MUST keep changes within scope and preserve existing work. Commits require explicit
instruction from a human or the loop controller. Agents MUST avoid pushing to remotes and
running destructive Git commands automatically.

## Project Constraints

- The repository contains the zapasOk React frontend for inventory management. The approved
  stack uses JavaScript and JSX, Vite, React Router, React Context, Fetch API, CSS Modules,
  and CSS custom properties.
- Use Vitest and React Testing Library for unit and component tests, Playwright for
  end-to-end and visual validation, and ESLint and Prettier for linting and formatting.
- Consult `docs/requirements/` for use cases, `docs/architecture/` for components and routes,
  `docs/design/index.md` and `docs/design/screens/` for visual references, `docs/api/` for
  contracts, and `specs/` for approved feature specifications. Use `AGENTS.md` for
  repository workflow and implementation guidance.

## Quality Gates

- **Acceptance and scope.** Verify the selected task against its acceptance criteria and
  check that the change stays within approved scope.
- **Architecture and integration.** Check applicable component boundaries, routes, API and
  mock conformance, session behavior, authorization rules, and mapping of backend field
  validation errors.
- **Tests.** Run relevant unit, component, and end-to-end tests. Cover affected user flows
  and permitted and denied access when roles or routing change.
- **Design.** For UI changes, verify desktop and mobile layouts against the available
  references and approved design system using Playwright screenshots. Check Ukrainian
  interface text and accessible controls.
- **Tooling.** Run applicable lint and formatting checks and verify the build where applicable.
- **Completion.** Record executed checks and outcomes in the progress log. If an applicable
  check fails or cannot be run, document the blocker and leave the task incomplete.

## Governance

This constitution governs project specifications, plans, implementation, and review. Feature
planning and task reviews MUST check compliance with applicable principles and record
supporting evidence or reference a documented, human-approved deviation. If approved sources
conflict, the agent MUST report the conflict and obtain human resolution before changing or
implementing the affected material.

An amendment MUST document the proposed text, rationale, affected artifacts, and any required
migration. A human maintainer MUST approve the amendment before adoption. Record the new
version and amendment date, preserve the original ratification date, and document required
follow-up for affected artifacts. Use MAJOR for incompatible removals or redefinitions,
MINOR for new principles or material expansions, and PATCH for clarifications and editorial
fixes that preserve existing obligations.

**Version**: 1.0.0 | **Ratified**: 2026-11-29 | **Last Amended**: 2026-11-29
