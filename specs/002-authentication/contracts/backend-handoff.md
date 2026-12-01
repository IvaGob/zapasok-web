# Authentication backend handoff

See the [published OpenAPI](../../../docs/api/authentication.openapi.yaml), [shared validation corpus](../../../docs/api/authentication-validation.json), [feature specification](../spec.md) and [approval record](../../../docs/api/authentication-approval.json). The maintainer confirmed frontend, product and backend agreement on the published contract and accepted OpenAPI 3.1.0 with OpenAPI Generator CLI 7.28.0 as the shared validator. The approval record preserves those attestations. This handoff identifies the specific choices still requiring explicit resolution.

| Owner | Responsibilities |
|---|---|
| Frontend | Exact form inputs, accessible errors and pending states, neutral confirmation, transient countdown, credentialed fetch and CSRF proof, session discovery and role presentation, navigation and state reconciliation. |
| Spring Boot | Canonical lookup and uniqueness, credential validation and hashing, session issuance and revocation, authorization, CSRF authority, abuse limits, token persistence and atomic transitions, recovery URL and email, observability redaction. |
| Shared | Endpoint and error semantics, validation vectors, role values, account neutrality, lifecycle guarantees, deployment assumptions and integration checks. |

## Required guarantees and implementation choices

Preserve the observable behavior, security guarantees and validation requirements in the specification and contract. The maintainer delegates backend implementation mechanisms to the backend team. Proposals labeled pending require agreement where they affect observable behavior.

### Mandatory backend guarantees

- Enforce an opaque HttpOnly session cookie, Secure in production, rotation at login, session expiry and revocation. The proposed limits of 30 minutes idle and 12 hours absolute remain pending backend agreement, with activity refreshing only the idle timeout. No remember-me. `expiresAt` is the absolute expiry timestamp in UTC for that issued session, not the current idle deadline. The response may return a refreshed absolute expiry only if the session was reissued, which ordinary activity does not do. `GET /api/auth/me` and successful authorized requests are proposed to refresh the server-side idle deadline. Agree the exact activity and touch rules before approval. Idle expiry or revocation can end access before `expiresAt`; server validity is authoritative.
- Meet the account-neutral recovery outcomes and every approved token property in spec.md. Acceptance of a request is distinct from email delivery. A 202 says only that the request was accepted for processing. A 202 MUST NOT be returned unless the service has secured an outcome that will either issue the latest link or fail without replacing an existing usable token. Email delivery may occur later. Any failure before successful issuance preserves the prior valid token. Successful issuance is the durable commit making the new token current and atomically superseding all predecessors. Its 60-minute lifetime starts at commit. Admission and provider acceptance alone do not constitute issuance. A delivery failure before commit that prevents issuance preserves an existing usable token. A post-commit delivery failure must remain account-neutral and cannot restore earlier tokens. Agree when delivery is attempted or acknowledged relative to commit and how post-commit failures are handled.
- Serialize concurrent recovery requests and resets so at most one token is current. If reset commits while another request is pending, that request must not later issue a link based on stale pre-reset state or supersede a post-reset token. Failed and rate-limited requests preserve the current token. Account-neutral accepted and throttled responses, 60-second minimum cooldown, stricter limits and longer retry values are mandatory.
- For a well-formed verification request, every unusable token (unknown, malformed token value, expired, used, superseded) returns 410 `RECOVERY_LINK_UNUSABLE`. Missing/mistyped request fields and malformed JSON return 400 `BAD_REQUEST`. Local absence or malformed query token may render the same invalid-link view without a request. Unusable links lead to the invalid-link view and fresh-link action. A generic 400 reports a request failure.
- Return only the approved masked recovery email after successful token verification. Agree the masking algorithm and accepted wire shape so a full address is rejected by the client decoder. Never reveal whether an account exists in request, resend, throttling or delivery outcomes.
- Strictly return the documented success body for 200 responses. Bodyless 204 responses have no payload. No success response may contain opaque session IDs, passwords or recovery tokens. 401 meaning is operation-specific. 403 alone does not invalidate an otherwise valid session.

### Optional implementation strategies

- Same-origin reverse proxy, Spring synchronizer token, session version counter, credential version, per-account lock, database transaction, outbox, provider idempotency key and encrypted delivery payload are options. The backend may choose equivalent mechanisms if it preserves the mandatory external behavior and concurrency guarantees.
- A recovery email may be sent synchronously or asynchronously. Do not make acceptance depend on a disclosure-prone address-specific response. If delivery can fail after acceptance, choose a neutral client response, retry/expiry policy and issuance boundary that preserves an existing token on unsuccessful issuance and never resurrects a superseded token.

## Cookie, origin and CSRF

- Prefer HTTPS with a reverse proxy serving SPA and `/api` from one origin. In development use an explicit Vite proxy or equivalent. Agree production and development origins and HTTPS cookie naming. The backend team owns trusted proxy configuration and forwarded-header handling. For plain HTTP loopback only, use a separately agreed unprefixed development cookie if Secure cookies are impractical.
- If split origins are required, prefer same-site HTTPS with cookies scoped to the API host. Configure an explicit frontend Origin allowlist, `Vary: Origin`, credentials, methods and preflight for `Content-Type` and `X-XSRF-TOKEN`, and expose `Retry-After`. Cross-site operation requires separate approval of SameSite=None; Secure, browser cookie policies and origin enforcement. Never mix credentialed CORS with a wildcard origin.
- The proposed defaults are 30 minutes idle and 12 hours absolute. Activity refreshes idle expiry only. The browser cookie is opaque and HttpOnly. On logout clear it using the issuance scope. Expiry and revocation checks apply to every protected operation. Ensure pre-reset logins cannot establish a usable session under obsolete credentials, and ensure discovery and old failures cannot overwrite newer browser cookies. Mechanisms are subject to backend choice.
- CSRF acquisition can establish a separate anonymous browser context. Bind the proof to that context or current session, rotate it on authentication changes, and reject missing or expired proof before any mutation. Record agreement on the published logout missing-session precedence and observable CSRF behavior. The backend team owns Spring filter ordering, deferred token materialization and BREACH handling. Public authentication operations use the same JSON error conventions. Production auth failures never redirect API requests to HTML forms.

## Recovery transactions and confidentiality

1. Validate syntax and canonicalize the submitted address using rules the team approves. Apply cooldown and additional limits without account-dependent response differences. The client uses `retryAfterSeconds` on 202 and matching `Retry-After` header and body on 429. A uniform 503 may signal a systemic failure.

   The proposed client fallback for 429 treats the header and body independently as positive delta seconds within the JavaScript safe integer range (decimal digits in the header, JSON integer in the body). Use the longer value if both are valid and disagree, or the sole valid value. If neither is valid, use 60 seconds for recovery request/resend and show generic wait-and-retry guidance without a countdown for other operations. This fallback neither makes a malformed response conforming nor replaces backend enforcement. A missing, malformed, out-of-range or sub-60 retry value on 202 is a decode failure, not a confirmed acceptance; retain existing context and allow manual retry. Never automatically replay an authentication mutation after a transport, decode or otherwise ambiguous failure.
2. Generate opaque tokens with sufficient cryptographic randomness. Their specific byte length and encoding are proposed contract details requiring backend review. Store and protect them in a way that prevents disclosure. Successful issuance is the atomic event at which the new token becomes current and all older tokens become unusable. Failed admission, unsuccessful issuance and rate limiting preserve existing usable tokens. Email delivery status is distinct from issuance status. The backend chooses any queueing, encryption, lock, transaction or idempotency mechanism needed to meet these outcomes.
3. Verification checks current validity without mutation or disclosure of the individual rejection reason. Missing or malformed tokens in the frontend go directly to invalid-link UI. For well-shaped JSON bodies containing a malformed token string or a well-formed unusable token, return the same 410. Malformed JSON and missing or mistyped fields return 400. On reset, validate the password authoritatively and recheck token validity at commit. Commit one winner per token under races, and serialize with issuance using account version or equivalent safeguards. Reset failure must leave an otherwise usable token available. Success consumes the token, publishes the new credential, and revokes all pre-reset sessions. Other browsers lose protected access on their next check or protected request. Recovery admission alone leaves the old password usable.
4. Build the action and copyable link using the configured allowlisted frontend origin and URL encoding for `/reset-password?token=…`. Do not derive origin from the request Host. Serve the reset route with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, and make all auth API results non-cacheable. Strip reset query and sensitive request bodies/headers at reverse proxy, access logs, APM, analytics, traces, exception capture and test evidence. Avoid third-party resources on the reset route. Keep the token off DOM text and application-managed persistence. The browser URL is the entry point and remains during the mounted flow to preserve current reload behavior. Replace the entry on controlled exit from the flow where possible. Configure the browser privacy headers before any subresource loads.

The proposed parser classifies missing/mistyped token fields, malformed JSON and other incorrect request shapes as 400, and unusable string token values in well-shaped bodies as 410, subject to earlier security, media type, size or rate-limit gates. The client handles missing or malformed URL tokens locally without HTTP. A generic 400 on a client-generated request is a request failure, not evidence that a link is unusable. Agree reset token-versus-password error precedence before publication.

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

### Remaining observable decisions

The five specification clarifications, masked reset hint and sign-out placement retain their recorded approvals. The following choices need explicit agreement where they affect clients or product behavior.

- Session expiry and idle refresh, production and development cookie policy and origins, observable CSRF behavior and logout precedence, and safe recovery-link origin and redaction policy.
- Pinned Unicode rules, username equivalence, email-shaped usernames and provisioning collisions, and recovery-address syntax, canonicalization, migration and IDN support.
- CR/LF handling and legacy credential compatibility, reset length, request-byte limits and preservation of exact accepted passwords. The shared corpus exercises candidate behavior.
- Recovery-token encoding, masked-hint wire format and decoder acceptance, and deterministic local masking of the submitted address.
- HTTP statuses and field codes, reset token-versus-password error precedence, neutral throttling and relevant limits and cooldown keys, and fallback for malformed retry metadata.
- Account-neutral recovery admission, issuance and reset ordering, and observable consequences of delivery failures before and after issuance.

The backend owns internal rate-limit controls, credential storage and legacy verification mechanisms, proxy configuration, and delivery mechanics within those guarantees.

### Future backend acceptance evidence

Actual Spring Boot implementation, deployment and integration tests are outside the prerequisites for frontend implementation. Collect the following evidence separately for backend acceptance.

- Verify with Spring integration and deployment tests. Check actual cookie attributes and replay resistance, session version invalidation across instances, filter and origin behavior, legitimate and forged CSRF flows, concurrency under storage failures, cross-account throttling parity including timing, delivery-job acknowledgement failure and out-of-order behavior, target URLs and redaction at every edge. Run shared Unicode vectors on JS and Java. Frontend mocks cannot certify these backend properties.
