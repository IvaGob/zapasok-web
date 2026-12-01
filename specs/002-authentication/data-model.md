# Data Model — Authentication and Account Recovery

The [published handoff](../../docs/api/backend-handoff.md) distinguishes observable guarantees from optional backend mechanisms. The shared vectors exercise the approved rules.

| Entity | Fields and ownership | Invariants |
|---|---|---|
| Account | Backend account ID, username, canonical username key, verified recovery email, role, credential version | Unique canonical username. Role is exactly `Employee` or `Owner`. Owner inherits Employee capabilities. Browser session payload needs only `Authenticated account.username` and `Authenticated account.role`. |
| Session | Backend opaque identifier, account reference, credential version, issue and activity timestamps and expiry policy. Frontend receives account and absolute UTC `expiresAt`. | Login rotates the ID. Logout revokes only the presented session. Reset revokes every prior session for that account. Credential versioning is one possible mechanism and is available in deterministic mocks. Sessions have a 30-minute idle timeout and 12-hour absolute lifetime with no remember-me. Only successful authenticated business operations refresh idle expiry, capped at the absolute deadline. Failed, anonymous and recovery requests, CSRF acquisition and discovery do not refresh idle expiry. Do not poll to keep sessions alive. `expiresAt` is absolute UTC expiry and the server remains authoritative. |
| Frontend identity | AuthProvider phase `pending`, `authenticated`, `anonymous` or `retryableFailure`, validated account only when authenticated, monotonically advancing generation and one active session-changing operation | Guards admit only authenticated users. Current-generation discovery or protected 401 can change identity. Successful reset and confirmed logout advance the generation before any route transition. |
| CSRF context | Server-issued anonymous or session-bound expectation, short-lived frontend memory value and generation | Shared client injects only for declared operations. Refresh across authentication changes and on explicit pre-handler rejection. |
| Recovery admission | Validated submitted address, canonical throttle key, backend receipt, retry interval and in-memory deadline | Initial and resend share one policy, known and unknown addresses share observable results. Frontend keeps submitted address and deadline only in memory. Mask locally from the submitted address. Use the published retry metadata and approved fallback. |
| Recovery token | Random secret, server-side digest, account, per-account issuance sequence, committed issue time, expiry and disposition | Canonical token encoding is 43 unpadded base64url characters for 32 random bytes. Issuance requires durable delivery-provider acceptance and committed activation. Activation makes the token current and atomically supersedes predecessors. A delayed earlier issuance cannot reactivate after a newer issuance or reset. Failed or throttled admission or unsuccessful issuance preserves an otherwise valid token. Delivery failure after commit never restores an earlier token. A stale pending issuance cannot publish after a reset. A token is unusable after use, supersession or 60 minutes. Verification reads validity. Reset consumes only on commit. |
| Password change | Token, exact new password and exact confirmation in transient form/request state. Backend owns validation, hash, consumption and revocation transaction. | Failure leaves credentials and token intact unless already invalidated by an independent operation. Success clears form and link state and carries only an ephemeral success flag to the done view. |
| Authenticated account | `username` is a nonempty string, `role` is exactly Employee or Owner | Strict success payload, with Owner inheriting Employee access. |
| Login input | `exact legacy password` | Nonempty, unchanged, exempt from reset length and composition rules. Native controls cannot capture CR/LF. If such credentials exist, backend deployment requires recovery or migration. |
| Recovery verification | `masked account hint` | Only present after successful verification. Use the same deterministic mask as local confirmation and strictly validate the published wire grammar. |

## Frontend transitions

- Mount starts session discovery. Pending and failure render only an accessible status or retry in the protected guard. A valid response opens the permitted route. An authoritative absent session redirects to `/login` with replacement. Public routes remain available in all phases.
- Capture the generation at request dispatch and check it after asynchronous boundaries, including body decoding. Guard a stable current-generation single flight for discovery and a shared mutation lock for sign-in, sign-out and reset. Abort obsolete reads, update operations and view results independently, and ignore aborts in user feedback.
- Failed sign-out keeps the last authoritative identity and reports that completion could not be confirmed. A successful sign-out or a definite missing-session response ends protected access. On an ambiguous transport failure, allow retry and honor subsequent authoritative discovery.
- Reset success clears protected identity immediately. A fresh post-reset discovery may establish an unrelated valid account from the current cookie. A pre-reset discovery or protected 401 may never update the new generation. Server-side revocation and concurrency guarantees cover mutations whose responses outlive a page or whose cancellations did not stop server processing.
- Forms use a synchronous submission guard in addition to disabled controls, plus a view generation and AbortSignal. A detached form cannot navigate or publish stale feedback. Confirmed identity mutations still reconcile through AuthProvider.
- Recovery confirmation uses a deadline from the response and computes remaining seconds from the clock. A direct entry or reload without in-memory context offers the recovery-form and login actions. A direct done entry without a successful outcome offers login with neutral copy. Invalid links and retryable link verification errors remain within `/reset-password`.

## Shared rules and test vectors

Specify default full case folding by the agreed Unicode CaseFolding table using C and F statuses, excluding Turkic T. Trim only the listed White_Space code points before folding. Match by the resulting code points. JS should send trimmed spelling, use the common parity corpus to assert keys, and never use locale lowercasing for identity. Java uses the same pinned rules for provisioning and login. Use Unicode 15.1.0 without normalization. Provisioned usernames reserve @ and recovery email is never a login alias.

White_Space is U+0009–000D, U+0020, U+0085, U+00A0, U+1680, U+2000–200A, U+2028–2029, U+202F, U+205F and U+3000. U+FEFF and U+200B are excluded. Decimal digits are Unicode General_Category=Nd in Unicode 15.1.0. JS iteration and Java code-point iteration must reject unpaired surrogates in reset inputs and must agree on supplementary characters. Freeze category data or verify parity across supported JS engines and the backend JDK. Java `isWhitespace` and JavaScript `trim()` alone have different sets.

| Case | Expected result |
|---|---|
| U+00A0 + `IRINA` + U+0085 | Username key `irina` |
| `Straße` and `STRASSE` | Same key `strasse` |
| Greek `Σ`, `σ`, `ς` | Same key `σ` |
| `İ`, `I`, `ı` | Keys are respectively i + U+0307, i, dotless ı |
| NFC `é` and NFD `e` + U+0301 | Distinct username keys |
| Legacy login password consisting of one space | Nonempty. Submit unchanged. Authenticate only if it matches the stored credential. |
| `a👍b c!dé` | Eight code points. Accept with exact confirmation. |
| `😀` repeated seven times | Seven code points despite 14 UTF-16 units. Reject. |
| ASCII, Arabic-Indic, fullwidth and supplementary mathematical Nd mixed into eight digits | Reject. Example `1٢３𝟜5٦７𝟠`. |
| Eight Unicode spaces including U+0085, U+00A0 and U+202F | Reject as all White_Space. A string of eight U+200B is outside that category and passes the stated composition rule. |
| `12345678 ` | Accept with the trailing space. Reject confirmation without it. |
| `abcdefgé` and `abcdefge` + U+0301 | Both meet length and composition. Reject as a confirmation pair. |
| 128 supplementary emoji, 129 supplementary emoji, lone U+D800 | Respectively accept, reject for length, reject malformed Unicode. |

Frontend validation gives immediate feedback. The backend independently enforces all reset rules and rejects mismatching confirmation even when the browser is bypassed.
