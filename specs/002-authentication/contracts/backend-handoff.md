# Authentication backend handoff

See the [published OpenAPI](../../../docs/api/authentication.openapi.yaml), [shared validation corpus](../../../docs/api/authentication-validation.json), [feature specification](../spec.md) and [approval record](../../../docs/api/authentication-approval.json). For the prior published revision, the maintainer confirmed frontend, product and backend agreement and accepted OpenAPI 3.1.0 with OpenAPI Generator CLI 7.28.0 as the shared validator. The approval record preserves those attestations. The sections below record the maintainer-approved policies for this revision.

| Owner | Responsibilities |
|---|---|
| Frontend | Exact form inputs, accessible errors and pending states, neutral confirmation, transient countdown, credentialed fetch and CSRF proof, session discovery and role presentation, navigation and state reconciliation. |
| Spring Boot | Canonical lookup and uniqueness, credential validation and hashing, session issuance and revocation, authorization, CSRF authority, abuse limits, token persistence and atomic transitions, recovery URL and email, observability redaction. |
| Shared | Endpoint and error semantics, validation vectors, role values, account neutrality, lifecycle guarantees, deployment assumptions and integration checks. |

## Maintainer-approved observable policies

### Session lifecycle

Sessions expire after 30 minutes idle or 12 hours absolute, with no remember-me. `expiresAt` is the absolute UTC expiry and the server remains authoritative. Only successful authenticated business operations refresh idle expiry, capped at the absolute deadline. Failures, anonymous requests, recovery operations, CSRF acquisition and session discovery do not refresh idle expiry. Do not poll to keep sessions alive. Login rotates the session identifier. Logout revokes the current session. Password reset revokes every session of the reset account and preserves unrelated valid sessions.

### Deployment and browser security

Use relative `/api` URLs and same-origin HTTPS in production. The production origin is deployment configuration. Use a Vite proxy for development with a local backend. The opaque production browser-session cookie is `__Host-zapasok-session` with HttpOnly, Secure, SameSite=Lax, Path=/, no Domain and no persistent remember-me lifetime. An explicitly documented unprefixed cookie is allowed only on HTTP loopback in development. Production attributes remain mandatory.

Use credentialed `GET /api/auth/csrf` and `X-XSRF-TOKEN` on the declared operations. Keep renewal generation-bound. Only an explicit pre-mutation CSRF rejection permits one automatic refresh and retry. Never replay mutations automatically after ambiguous transport or decode failures. Logout returns 401 `SESSION_REQUIRED` for missing or expired sessions, 403 `CSRF_REJECTED` before mutation for invalid proof on a live session, and bodyless 204 with matching-scope cookie clearing on success. Auth API failures use JSON errors and do not redirect to HTML forms.

Generate the email action and copyable link from the configured allowlisted frontend origin using `/reset-password?token=…`. Never derive the origin from the request Host. Serve the reset route with `Referrer-Policy: no-referrer` and `Cache-Control: no-store` before subresources load. Auth API responses use `Cache-Control: no-store`. Strip reset queries and sensitive headers and bodies from reverse proxy and access logs, APM, analytics, traces, exception capture and test evidence. Avoid third-party reset resources. Keep the token out of rendered text and frontend-managed persistent storage. Keep the query while the reset flow is mounted and replace the entry on controlled exit where possible.

### Identity and validation

Use Unicode 15.1.0 data or an equivalent verified implementation for default full case folding (C and F mappings, excluding Turkic T), `White_Space` and General_Category `Nd`. Usernames are trimmed using `White_Space`, with no NFC or NFKC. Send trimmed spelling and keep canonical case-folded lookup and uniqueness backend-authoritative. Reserve `@` in provisioned usernames. Recovery email is never a sign-in alias. Resolve incompatible existing usernames and canonical collisions before production deployment.

Trim surrounding Unicode `White_Space` from recovery addresses. Accept an ASCII dot-atom local part of at most 64 characters and an ASCII DNS-style domain containing at least two dot-separated labels, with at most 254 characters total after trimming. Each label has 1–63 ASCII letters, digits or hyphens and starts and ends with a letter or digit. Quoted local parts, address literals, internationalized email and IDNs (including ASCII IDN labels) are outside v1. Lowercase the ASCII local part and domain, preserve plus aliases and dots as distinct, and require one unique verified address per recoverable account. Resolve existing collisions without silently merging accounts.

New passwords contain 8–128 Unicode scalar values. Reject malformed Unicode, CR/LF, all-`Nd` and all-`White_Space` passwords. Preserve other accepted characters exactly and require exact confirmation. Legacy sign-in continues to submit the captured nonempty password unchanged and is exempt from reset length and composition rules. If legacy CR/LF passwords exist, provide recovery or migration before production deployment because native single-line inputs cannot capture them. The auth JSON request-body budget is 64 KiB. The backend may allow a larger legacy sign-in budget for compatibility. Reject oversize with 413 and never silently truncate. Argon2id is preferred and the backend chooses compatible hashing, parameters, salts and migration.

### Recovery token and masking

Encode 32 cryptographically random bytes as exactly 43 canonical unpadded base64url characters. Enforce canonical encoding, including the unused bits in the last character. A missing or malformed URL token stays local and renders the invalid-link state. Verify a submitted token without consuming it. Reset rechecks validity at commit and atomically consumes the token, changes the password and revokes the affected account’s sessions.

Use the canonical domain in both the local confirmation mask and verified wire hint. The local-part mask is exactly three U+2022 bullets, preceded by the first local-part character only when the original local part has at least two characters and starts with an ASCII letter or digit. Canonicalization makes any revealed letter lowercase. Examples: `i•••@example.com` and `•••@example.com`. The exact wire grammar is an optional lowercase ASCII letter or digit, three U+2022 bullets, `@`, and a lowercase domain satisfying the v1 DNS-style domain rules and no longer than 252 characters under the address length limit. Reject malformed or unexpectedly unmasked hints as invalid success payloads. Verification never returns a full address.

### HTTP errors and retry behavior

Use the published status, machine-readable codes and field mappings. Malformed JSON and invalid request structure return 400 `BAD_REQUEST`. After structural validation and applicable security gates, an unusable token string takes precedence over password field errors and returns 410 `RECOVERY_LINK_UNUSABLE` without revealing why. A generic 400 is a request failure. A valid token with invalid password fields returns 422 `VALIDATION_FAILED`. Use the existing `INVALID_FORMAT` field code for CR or LF in a new password. Other applicable request gates, such as request size, media type and rate limits, remain in effect.

On 429, send matching positive integer delta seconds in `Retry-After` and `retry.retryAfterSeconds`. The client checks both independently as safe integers. Honor the longer value if they disagree and treat the disagreement as a contract inconsistency. Honor the sole valid value if only one is valid. If neither is valid, show generic retry feedback, using a conservative 60-second local fallback for recovery request/resend. Never automatically replay an ambiguous mutation. A 202 must contain valid retry timing of at least 60 seconds. Otherwise treat it as a decode failure, preserve existing context and allow manual retry. The server remains authoritative and applies equivalent observable throttling for known and unknown canonical addresses. Internal abuse keys and additional limits stay backend-owned and are not exposed to clients.

### Recovery admission and delivery

Use account-neutral asynchronous admission. A 202 acknowledges acceptance for processing and starts the minimum cooldown. It does not establish account existence, token issuance or delivery. Successful issuance requires durable delivery-provider acceptance and committed token activation. Commit activates the token, atomically supersedes older tokens and starts the 60-minute lifetime. Provider acceptance alone does not activate a token. Failed admission, throttling or failed issuance preserves any otherwise usable token. Post-issuance delivery failure never restores a superseded token. An older or delayed attempt cannot activate a token after a newer committed issuance or successful reset. The backend team owns the ordering window between provider acceptance and activation.

### Delegated backend implementation

The backend team chooses internal session storage, distributed revocation, Spring filter ordering and CSRF internals, provisioning and migration, hashing, abuse controls, and delivery queue, storage, locking and idempotency mechanisms within the approved guarantees.

## Client error mapping

Use HTTP status and stable code, with an optional local lookup of recognized field codes. Fall back to generic local feedback on malformed error bodies. Invalid required success payloads are decode failures.

| Condition | Contract / client signal | Ukrainian UI example |
|---|---|---|
| Invalid input or request size | `VALIDATION_FAILED` field codes or request errors | «Перевірте введені дані». Field feedback such as «Введіть електронну адресу» or «Паролі не збігаються». |
| Invalid credentials | 401 `INVALID_CREDENTIALS` on sign-in | «Неправильний логін або пароль». |
| Missing, expired or revoked session | 401 `SESSION_REQUIRED` or contextual protected 401 | «Увійдіть, щоб продовжити». |
| Insufficient access | 403 `FORBIDDEN` | «У вас немає доступу до цієї дії». |
| Missing, expired or invalid CSRF proof | 403 `CSRF_REJECTED` | «Не вдалося підтвердити запит. Спробуйте ще раз». |
| Invalid, expired, used or superseded link | 410 `RECOVERY_LINK_UNUSABLE` | «Посилання недійсне». |
| Throttling | 429 `RATE_LIMITED` with retry metadata | «Спробуйте ще раз через …». |
| Temporarily unavailable | 503 `SERVICE_UNAVAILABLE` | «Сервіс тимчасово недоступний. Спробуйте ще раз». |
| Unexpected server or invalid success payload | 500 `INTERNAL_ERROR`, other HTTP failure or decode failure | «Не вдалося виконати дію. Спробуйте ще раз». |
| No HTTP response | Transport error | «Не вдалося з’єднатися із сервісом. Спробуйте ще раз». |

## Approval and backend acceptance

The approval record carries forward the five original clarifications, masked hint, sign-out placement and prior agreement. The observable policies above are approved by the maintainer for this revision. The record distinguishes those decisions from earlier backend agreement and final publication evidence.

### Future backend acceptance evidence

Actual Spring Boot implementation, deployment and integration tests are outside the prerequisites for frontend implementation. Collect the following evidence separately for backend acceptance.

- Verify with Spring integration and deployment tests. Check actual origin configuration, cookie attributes and replay resistance, session version invalidation across instances, filter and origin behavior, legitimate and forged CSRF flows, concurrency under storage failures, cross-account throttling parity including timing, delivery-job acknowledgement failure and out-of-order behavior, target URLs and redaction at every edge. Run shared Unicode vectors on JS and Java and verify production account compatibility, including canonical collisions and legacy CR/LF remediation if applicable. Verify request-byte enforcement without truncation. Frontend mocks cannot certify these backend properties.
