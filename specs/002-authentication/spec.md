# Feature Specification: Authentication and Account Recovery

**Feature Branch**: `002-authentication`

**Created**: 2026-11-30

**Status**: Approved requirements. T001 contract decisions and task-list approval remain open.

**Input**: Complete the zapasOk sign-in, password recovery, and session experience on the existing frontend foundation.

## Clarifications

### Session 2026-11-30

- Q: How should zapasOk match the username entered at sign-in? → A: Sign-in accepts usernames only. Ignore case and trim surrounding whitespace. The backend enforces username uniqueness using the same rules. Passwords remain case-sensitive and are never trimmed or normalized. Email is used exclusively for account recovery.
- Q: What should happen to older recovery links when a new link is issued for the same account? → A: Only the latest issued token remains valid. Successful issuance atomically invalidates all earlier tokens for that account. Failed or rate-limited requests preserve existing valid tokens. Each token expires 60 minutes after issuance and is single-use.
- Q: How long should users wait before they can resend a recovery email? → A: Each accepted request starts a 60-second resend cooldown. The backend independently enforces it and may impose stricter limits. The frontend displays the remaining cooldown and honors any longer server-provided retry interval. Reload does not bypass server enforcement. Cooldowns, throttling responses, and retry guidance are account-neutral.
- Q: How should the browser authenticate requests after sign-in? → A: Use opaque, backend-managed session cookies with HttpOnly, Secure in production, and an appropriate SameSite policy. Rotate the identifier on successful sign-in. Sign-out revokes the current session and a successful password reset revokes all sessions for that account. Restore state through AuthProvider and the shared HTTP client. Preserve CSRF protection for applicable state-changing requests and keep session credentials out of JavaScript-managed storage.
- Q: What exact rules should zapasOk apply to a new password? → A: Require at least eight Unicode code points. Reject all-decimal-digit and all-whitespace passwords. Allow Unicode, spaces and special characters without separate complexity requirements. Preserve input exactly and require exact confirmation. Frontend and backend use equivalent rules. Planning determines maximum length and hashing compatibility. Existing sign-in credentials are exempt from the new-password policy.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in (Priority: P1)

As an Employee or Owner, I can enter my username and password and reach the application with my assigned permissions.

**Why this priority**: Sign-in is the entry point for all inventory work.

**Independent Test**: Sign in from an anonymous browser with controlled responses for each role and each failure outcome.

**Acceptance Scenarios**:

1. **Given** a signed-out user, **when** they submit valid credentials, **then** they land at `/` with navigation for the assigned role.
2. **Given** a username that is empty after trimming or an empty password, **when** the user submits, **then** the relevant field identifies the problem and the user can correct it without a request being sent.
3. **Given** invalid credentials, an unavailable service, or an unexpected response, **when** sign-in fails, **then** the same form shows actionable feedback and allows retry. Invalid credentials produce a generic rejection that does not identify which credential was wrong.
4. **Given** an existing account, **when** the user enters its username with different capitalization and surrounding whitespace and the exact password, **then** sign-in succeeds. Changing password case or whitespace is a credential change. A recovery email address does not serve as a sign-in identifier.
5. **Given** a delayed sign-in response, **when** the user submits again by keyboard or pointer, **then** pending feedback remains visible and only one submission is in flight.

### User Story 2 - Request a recovery link (Priority: P2)

As a user who forgot my password, I can request a recovery link by email and see what to do next.

**Why this priority**: This restores access while protecting account membership.

**Independent Test**: Start at the recovery form and use controlled outcomes for a registered address, an unregistered address, invalid input, and a service failure.

**Acceptance Scenarios**:

1. **Given** the sign-in form, **when** the user selects «Забули пароль?» and submits a syntactically valid address that receives an accepted outcome, **then** «Перевірте пошту» appears with the masked address, link lifetime, spam-folder guidance, resend action, and return-to-login action. This experience is equivalent for registered and unregistered addresses.
2. **Given** a missing or malformed address, **when** the user submits, **then** the email field provides a correction message and no request is sent. A service failure keeps the user on the form with retry feedback.
3. **Given** the confirmation view, **when** the resend countdown is running, **then** resend is unavailable and the remaining wait is visible. After the wait, an accepted resend stays on the same confirmation view and restarts the countdown. A failed resend gives retry feedback without suggesting whether an account exists.
4. **Given** an accepted recovery request, **when** the user reloads or tries again from the request form before the cooldown ends, **then** the backend still enforces the wait. If the backend returns a longer retry interval, the frontend displays and honors it. Registered and unregistered addresses receive equivalent throttling and retry guidance.
5. **Given** either recovery view, **when** the user selects a return-to-login action, **then** they reach `/login`. The confirmation view's back action returns to the request form.

### User Story 3 - Set a new password (Priority: P2)

As a user with a valid recovery link, I can choose a new password and return to sign-in when it has been changed.

**Why this priority**: Completing the reset restores access with the replacement password.

**Independent Test**: Open a controlled valid link in a fresh browser and exercise invalid input, a retryable save failure, and a successful save.

**Acceptance Scenarios**:

1. **Given** a valid link, **when** the link is checked, **then** «Новий пароль» presents a new-password field, a confirmation field, password visibility controls, and the requirements shown in the designs.
2. **Given** a password shorter than eight Unicode code points, a password made up entirely of Unicode decimal digits, an all-whitespace password, or mismatching fields, **when** the user attempts to save, **then** the unmet condition is identifiable and the save is blocked. Approved field validation returned by the service is shown with the relevant field.
3. **Given** a matching password that meets the rules, **when** the save succeeds, **then** «Пароль змінено» appears and its «Увійти» action opens sign-in. In the controlled lifecycle, the replacement password works and the prior password is rejected. Every pre-reset session for that account, including one in the resetting browser, loses protected access on its next session check or protected request.
4. **Given** an otherwise valid password with non-ASCII characters, spaces, or punctuation, **when** the user confirms it exactly, **then** those characters are accepted. A confirmation that differs only in whitespace, case, or Unicode normalization fails.
5. **Given** an unavailable service or unexpected failure during save, **when** the outcome is received, **then** the form explains the failure, allows retry, and does not show the success confirmation.

### User Story 4 - Recover from an invalid link (Priority: P2)

As a user with an unusable recovery link, I can request a fresh one.

**Why this priority**: Users can recover from expired, broken, or previously used links without getting stuck.

**Independent Test**: Open missing, malformed, expired, used, and superseded link cases directly and simulate expiry between link verification and submission.

**Acceptance Scenarios**:

1. **Given** a missing, malformed, invalid, expired, used, or superseded token, **when** the reset flow determines the link cannot be used, **then** `/reset-password` shows «Посилання недійсне» without a password form. «Надіслати нове посилання» opens `/forgot-password` and the return-to-login action opens `/login`.
2. **Given** a link that expires or is used elsewhere while its form is open, **when** the save reports that the link is no longer valid, **then** the invalid-link view replaces the form and the entered passwords are no longer shown.
3. **Given** a temporary outage during link verification, **when** verification fails, **then** the reset view explains the failure and permits retry without claiming the link is invalid.

4. **Given** an outstanding valid link, **when** a newer token is successfully issued for the same account, **then** the older link becomes unusable as part of the same issuance. Failed or rate-limited requests leave the outstanding valid link usable.

---

### User Story 5 - Continue or end a session safely (Priority: P1)

As an authenticated user, I can reload and keep working while my session is valid, and sign out when finished.

**Why this priority**: Session handling preserves authorized access and protects shared devices.

**Independent Test**: Start with controlled valid, expired, and anonymous sessions, reload protected addresses, and exercise sign-out with both accepted and failed outcomes.

**Acceptance Scenarios**:

1. **Given** a valid session, **when** a protected address is reloaded, **then** the user retains their role and permitted page. Pending session resolution reveals no protected content and causes no premature redirect to sign-in.
2. **Given** no session, an expired session, or an unauthorized response in a protected context, **when** access is resolved, **then** protected content is inaccessible and navigation settles at `/login`. An unauthorized response within a public authentication flow leaves that view usable.
3. **Given** a signed-in user, **when** sign-out succeeds, **then** the user reaches `/login` and protected content remains inaccessible through reload, direct navigation, and browser Back. If sign-out cannot be confirmed, the UI communicates that outcome and provides a retry without claiming sign-out succeeded. A later authoritative session result still applies.
4. **Given** the three access states, **when** the user opens shared, Owner-only, public, or unknown routes, **then** the existing route rules and Ukrainian 404 continue to apply. Employees are redirected to `/` from Owner-only routes and see no Owner-only navigation. Owners can use both protected groups.

### Edge Cases

- Reloading or directly opening the email confirmation without request context leaves a usable view with a recovery-form action. Address display and resend require the original request context.
- Direct access to the password-changed route without a confirmed reset outcome still permits return to sign-in and makes no claim that a password was changed. These direct-entry fallbacks use the existing public views.
- Double-clicks and repeated Enter presses during any pending submission produce one in-flight operation. Leaving a form during a request prevents a late response from navigating away from the current view or showing stale feedback.
- An unavailable or unexpected session check keeps protected content inaccessible and offers retry. A forbidden response alone does not clear a valid session.
- A successful reset consumes the link. A recovery request alone leaves the existing password usable. All active sessions for the account are revoked on successful reset. Concurrent authentication operations MUST NOT let a stale session result restore access after confirmed sign-out or password reset.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The frontend MUST preserve the foundation's authentication state ownership, public and authenticated layouts, route guards, navigation, shared request handling, and 404 behavior.
- **FR-002**: `/login` MUST accept only a username and password. Username matching MUST ignore case and trim surrounding whitespace, and the backend MUST enforce uniqueness using the same matching rules. Email MUST be used exclusively for recovery. Passwords MUST remain case-sensitive and MUST be passed unchanged, including any whitespace. The form MUST require a username after trimming and a nonempty password without applying the new-password policy to existing credentials. It MUST mask the password by default, provide the sign-in visibility control on desktop as shown in the reference, with the mobile sign-in layout following its reference without that control, link to `/forgot-password`, and send successful sign-in to `/`.
- **FR-003**: `/forgot-password` MUST validate the entered email address before submitting. Accepted requests MUST lead to `/forgot-password/sent` without observable differences in confirmation text, masking, or resend behavior based on account existence.
- **FR-004**: The confirmation MUST show the masked submitted address when available, the one-hour link lifetime, the spam-folder guidance, and resend with a visible countdown starting at 60 seconds after each accepted request and appropriate pending and retry states. The backend MUST enforce the cooldown independently of the frontend and MAY apply stricter abuse limits. The frontend MUST honor any longer retry interval returned by the backend. Reloading MUST NOT bypass server-side limits. Cooldown behavior, throttling responses, and retry guidance MUST be account-neutral.
- **FR-005**: The reset flow MUST accept the recovery token at `/reset-password?token=…` and resolve link validity before offering password entry. The invalid-link design MUST be a state of `/reset-password` with actions to request a new link or return to sign-in. Each recovery token MUST be single-use and expire 60 minutes after issuance. Successful token issuance MUST atomically invalidate every earlier token for the same account. Failed or rate-limited recovery requests MUST preserve any existing valid token.
- **FR-006**: The valid reset form MUST mask both password fields by default, offer their visibility controls, and communicate whether the password has at least eight Unicode code points, is neither entirely Unicode decimal digits nor entirely whitespace, and exactly matches the confirmation. The policy MUST allow Unicode characters, spaces, and special characters without requiring uppercase, lowercase, digits, or special characters as separate complexity rules. The frontend and backend MUST preserve the exact password without trimming, case conversion, or Unicode normalization and MUST apply equivalent validation, including consistent Unicode digit and whitespace definitions. The form MUST block invalid submissions and display applicable service validation errors alongside the relevant fields. Any account hint shown on this form MUST be authorized by successful link verification.
- **FR-007**: A confirmed password change MUST lead to `/reset-password/done`, with an action to return to sign-in. The recovery process MUST leave the current password unchanged until a reset succeeds and MUST support reauthentication with the replacement password after success. The backend MUST invalidate all active sessions for the account on success, including the current session if present.
- **FR-008**: Authentication operations MUST show an accessible pending state, prevent duplicate concurrent submissions, and distinguish invalid input, invalid credentials or an invalid link where applicable, service unavailability, and unexpected failures. Retryable errors MUST offer a way to retry from the current view.
- **FR-009**: The backend MUST create, expire, authorize, and revoke sessions using an opaque HttpOnly cookie with Secure in production and a deployment-appropriate SameSite policy. The backend MUST rotate the session identifier after successful authentication. A valid server session MUST survive reload. Expired or invalid sessions MUST remove protected access. Sign-out MUST end the session on confirmed success. Protected unauthorized responses MUST lead to sign-in and public unauthorized responses MUST avoid redirect loops. A forbidden response alone MUST preserve an otherwise valid session. Session restoration MUST use the existing authentication provider and shared HTTP client. The shared client MUST preserve credentialed requests and the existing CSRF integration, with CSRF protection required for applicable state-changing requests. Remember-me is outside scope because neither sign-in reference shows that option.
- **FR-010**: Visitors MUST be redirected from protected routes to `/login`. Employees MUST be redirected from `/purchase`, `/products`, and `/suppliers` to `/` and see none of those navigation entries. Owners MUST retain access to the shared routes `/`, `/stock`, `/stock/:id`, `/receive`, and `/shift`, plus all Owner-only routes. Public authentication routes MUST remain accessible in all session states.
- **FR-011**: Passwords, session credentials, and recovery tokens MUST be kept out of persistent frontend-managed storage and application logs. Recovery tokens MUST be confined to the approved recovery flow and MUST NOT appear in rendered text or error messages. Session credentials MUST NOT be stored in localStorage, sessionStorage, or any other JavaScript-managed storage. The backend MUST authorize protected operations independently of frontend guards.
- **FR-012**: All six authentication views MUST follow the indexed desktop and mobile references and the existing design system, with Ukrainian text, accessible labels and errors, keyboard operation, visible focus, and status feedback available to assistive technology. Loading and error states without exports MUST use existing design-system patterns within the six views. New authentication baselines MUST pass a separate human checkpoint before adoption. Normal verification MUST compare the approved foundation shell baselines without writing to them. The scoped T014 checkpoint permits the maintainer to replace the two shell baselines with exact reviewed candidate bytes after preliminary review. Full mandatory comparison against those bytes MUST pass before the human commit. Preserve the previous approved bytes in Git history. Additional screens and redesigns require human approval.
- **FR-013**: All in-scope authentication and authorization scenarios MUST be independently verifiable using controlled service responses without a running backend. Controlled checks MUST cover each role, session restoration and expiry, sign-out success and failure, public and protected unauthorized outcomes, forbidden outcomes, account-neutral recovery and resends, link rejection and outages, reset success and reauthentication, and duplicate submissions or stale responses. Production MUST grant zero mock sessions and have no dependency on mock services.

### Key Entities *(include if feature involves data)*

- **Account** — A username unique after case-insensitive matching and trimming, and a registered recovery email address associated with an Employee or Owner role.
- **Session** — Server-confirmed access for an account and role, with pending, valid, absent, or invalid status from the user's perspective.
- **Recovery request** — A request for a link using a submitted address, with an account-neutral confirmation and a resend wait.
- **Recovery link** — A time-limited, single-use link whose validity determines whether a password change can proceed.
- **Password change** — A confirmed replacement of the account password using a valid recovery link.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Both roles can complete sign-in at desktop and mobile widths using the keyboard, and each delayed sign-in, request, resend, or reset attempt produces at most one concurrent submission even with repeated activation.
- **SC-002**: Registered and unregistered recovery addresses yield equivalent visible confirmation, resend, throttling, and retry outcomes in every controlled comparison. Attempts after reload remain subject to the same server-enforced cooldown. Missing, malformed, invalid, expired, used, and superseded links all provide the same request-new-link path.
- **SC-003**: All six authentication views match their paired references at the exported desktop (1440 × 900) and mobile (390 × 844) sizes. Every form control and action is keyboard operable, and every validation error and pending status is available without relying on color alone.
- **SC-004**: All 39 combinations of 13 documented route patterns and three session states resolve to the expected access outcome. Each role passes reload and sign-out checks, and the Ukrainian 404 is reachable in all three session states.
- **SC-005**: The full lifecycle can be verified without a live backend. Frontend and backend password-validation cases agree on code-point counts, Unicode decimal digits and whitespace, exact confirmation, and preservation of accepted input. Production verification finds zero mock sessions, and inspection of covered flows finds zero passwords, session credentials, or recovery tokens in frontend-managed persistent storage or application logs.

## Assumptions

- The completed [frontend foundation](../001-frontend-foundation/spec.md), [use-case diagram](../../docs/requirements/use_case_zapasok.drawio), [component diagram](../../docs/architecture/frontend_react_components_zapasok.drawio), and [routing diagram](../../docs/architecture/frontend_routes_zapasok.drawio) define the existing boundaries. A successful sign-in goes to `/` regardless of the preceding URL.
- Verified exports from the [design index](../../docs/design/index.md) are the visual references. The recovery email export guides backend email content and link handoff. Backend implementation, persistence, email delivery, user administration, self-service registration, social login, multi-factor authentication, inventory work, and shell redesign are out of scope.
- The email export shows a sample `/reset/…` URL, while the routing diagram, foundation, and design index specify `/reset-password?token=…` for the frontend. The backend-generated email action and copyable fallback MUST lead to the documented frontend route. The example URL in the artwork is illustrative. Planning must agree the deployed frontend origin and safe URL generation with the backend team.
- **Approved planning decisions**: After successful recovery-token verification, display a masked recovery email address. This is an approved minor deviation from the full address shown in `d07_novyi_parol 1.png` and `m10_novyi_parol 1.png`; preserve all other reference requirements. Plan an accessible «Вийти» action in the bottom section of the existing desktop Sidebar and in a mobile header or suitable location outside BottomNav. The displayed 0:45 is an example countdown state.
- **Open contract decisions**: Proposed backend session defaults are a 30-minute idle timeout and 12-hour absolute lifetime. Activity refreshes idle timeout but never extends absolute lifetime. No remember-me. Define `expiresAt` as the absolute session expiry in UTC. Server validity remains authoritative because idle expiry or revocation can end a session earlier. The expiry and activity policy is pending backend agreement. The maximum new-password length remains a proposed 128 Unicode code points, subject to hashing and request-limit agreement. Hashing strategy is delegated to the backend team, subject to exact password compatibility. Native single-line HTML password inputs remove CR and LF from captured values. Preserve captured password values exactly, with no trimming or normalization, and resolve support for CR/LF after checking legacy credentials and input requirements. Keep shared JavaScript/Java validation vectors. Username equivalence and uniqueness are backend-authoritative; frontend tests assert the approved behavior without implementing an independent case-folding table.
- T001 requires recorded agreement on the remaining observable contract choices listed in the [published handoff](../../docs/api/backend-handoff.md#approval-and-backend-acceptance) before API-dependent implementation. The published [OpenAPI](../../docs/api/authentication.openapi.yaml) and [approval record](../../docs/api/authentication-approval.json) record the current agreement and validation evidence. The backend owns account lookup, credential verification, session authority, authorization, token lifecycle, password enforcement, throttling and email delivery. The frontend owns form feedback, pending and retry states, and navigation based on agreed outcomes. The maintainer delegates implementation strategy to the backend team subject to the agreed API behavior, security guarantees and validation requirements, including account neutrality. Spring Boot implementation, deployment and integration tests are future backend acceptance evidence. The requested shell baseline change must pass the feature-scoped Ralph `manual_baseline` human checkpoint before the replacement baselines become mandatory.
