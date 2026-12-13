# zapasOk Frontend Agent Instructions

## Project Overview

zapasOk is a web-based inventory management system.

This repository contains only the React frontend.
The backend is developed separately using Spring Boot.

The application supports two user roles:

- Employee
- Owner

Owners inherit employee functionality and have additional
administrative permissions.

## Sources of Truth

Before implementing functionality, consult the relevant sources:

- `docs/requirements/` — functional requirements and use cases
- `docs/architecture/` — component architecture and routing
- `docs/design/index.md` — design reference index
- `docs/design/screens/` — original Figma screen exports
- `docs/api/` — API contracts
- `.specify/memory/constitution.md` — project principles
- `specs/` — approved feature specifications

Original project documentation must not be modified
without explicit human approval.

If approved sources conflict, report the conflict instead
of silently choosing one.

## Technology Stack

- React
- JavaScript and JSX
- Vite
- React Router
- React Context
- Fetch API
- CSS Modules
- CSS Custom Properties
- Mock Service Worker (MSW)
- Vitest
- React Testing Library
- Playwright
- ESLint
- Prettier

Do not introduce additional dependencies without
a justified requirement.

## Architecture

Follow the provided React Components Diagram.

Preserve the responsibilities of:

- App
- AuthProvider
- AppRouter
- PublicLayout
- AppLayout
- RequireAuth
- RequireOwner
- Sidebar
- BottomNav
- AlertsBell
- useAuth
- useApi
- API client
- API endpoints
- Shared UI components

Avoid unnecessary architectural abstractions.

Keep components focused and reusable.

Do not duplicate business logic across pages.

## Routing

Public routes:

- /login
- /forgot-password
- /forgot-password/sent
- /reset-password
- /reset-password/done

Authenticated routes:

- /
- /stock
- /stock/:id
- /receive
- /shift

Owner-only routes:

- /purchase
- /products
- /suppliers

Unauthenticated users must be redirected to /login.

Employees attempting to access owner-only routes
must be redirected to /.

Owner-only navigation items must not be displayed
to employees.

## UI and Design

Follow the supplied Figma references.

Read `docs/design/index.md` before implementing UI.

Use the provided design system as the primary
visual reference.

Centralize design tokens in tokens.css.

Use reusable components instead of duplicated markup.

Support desktop and mobile layouts.

Use Ukrainian for user-facing interface text.

Do not invent new visual styles when a reference exists.

Missing design references must be handled consistently
with the approved design system.

Use semantic HTML and accessible form controls.

## API Contract-First Development

The backend is developed by another team.

Define API contracts before implementing features
that depend on backend communication.

Use OpenAPI contracts stored in docs/api/.

Every proposed endpoint must define:

- HTTP method
- URL
- Request parameters
- Request body
- Response body
- HTTP status codes
- Validation errors
- Authentication requirements
- Authorization requirements

Do not silently change an approved API contract.

The frontend must not implement backend responsibilities,
including production authentication, forecasting,
database persistence or email delivery.

## API Client

All backend requests must use the centralized API client.

Use credentials: "include" for cookie-based sessions.

Support the X-XSRF-TOKEN header according to the
approved CSRF contract.

Handle HTTP 401 responses consistently.

Avoid redirect loops on public authentication routes.

Map backend validation errors to the appropriate form fields.

Never store production session credentials in localStorage.

## Mock Backend

Use Mock Service Worker for development and testing.

Enable mocks through VITE_USE_MOCKS=true.

Mocks must follow the approved OpenAPI contracts.

Mock handlers should support:

- Successful responses
- Validation errors
- Unauthorized requests
- Forbidden requests
- Empty states
- Server errors

Mock authentication must not be enabled in production
deployments.

Do not embed mock responses directly inside UI components.

## Testing

New functionality must include appropriate tests.

Use Vitest and React Testing Library for unit
and component testing.

Use Playwright for end-to-end testing.

Test user-visible behavior rather than
implementation details.

Test relevant authorization rules.

Do not weaken or remove existing tests merely
to make them pass.

Never report tests as successful unless executed.

## Spec-Driven Development

Follow the approved feature specification,
implementation plan and task list.

Do not implement functionality outside
the current task scope.

Do not change approved requirements to match
an incorrect implementation.

If requirements are ambiguous, document the issue
and request clarification.

For moderately sized future features, aim for 8–12 cohesive vertical tasks
with concise acceptance criteria, adjusted to scope. Agree API contracts
before implementation. Configure targeted independent checks for slices,
broader checks at integration milestones, and full regression verification
for the final task. Where baseline adoption is needed, group it into a final
human visual checkpoint where practical and retain all required approvals.

## Development Loop

During each implementation iteration:

1. Read the current specification and plan.
2. Read the current task list and progress log.
3. Inspect the existing implementation.
4. Select one actionable incomplete task.
5. Implement only that task.
6. Add or update relevant tests.
7. Run applicable validation checks.
8. Mark the task complete only when validated.
9. Update the progress log.
10. Stop the iteration.

Never mark unfinished work as complete.

## Git Rules

Keep changes focused on the current task.

Do not push to remote repositories.

Do not create commits unless explicitly instructed
by the human or loop controller.

Do not discard existing changes.

Do not modify unrelated files.

Never use destructive Git commands automatically.

## Security

Never expose credentials, session tokens or secrets.

Do not add real credentials to source files.

Frontend route guards are not a replacement
for backend authorization.

Do not disable security mechanisms to simplify
implementation.

## Completion Criteria

A task is complete only when:

- Its acceptance criteria are satisfied.
- Relevant tests pass.
- Applicable lint checks pass.
- The application builds successfully when applicable.
- The implementation follows approved architecture.
- The implementation matches the available design references.
- The progress log has been updated.

If validation cannot be completed, report the blocker
and leave the task incomplete.

## Ralph Loop Controller Mode

When operating under the Ralph Loop Controller,
the following rules override earlier task completion
and progress tracking instructions. See the Spec Kit and Ralph workflow in
[README-SDD.md](README-SDD.md). Task IDs belong to the selected specification.

- The controller selects the task.
- Reviewers remain read-only.
- Human checkpoints require real human decisions.
- Use the design index and configure Figma references relevant to the task.
- Any Git push is human-controlled.
- The agent implements only the selected task.
- The agent runs task-specific verification.
- The agent reports actual results and evidence.
- The agent must not edit task completion checkboxes.
- The agent must not modify progress.md.
- The agent must not create Git commits.
- The agent must not modify the controller,
  its configuration or its prompts.

The controller is responsible for:

- Independent verification
- Requesting independent code review
- Updating tasks.md
- Updating progress.md
- Creating Git commits
- Playing completion notifications

Human approval remains mandatory for T018.

Automated agents must never approve or replace
visual regression baselines.
