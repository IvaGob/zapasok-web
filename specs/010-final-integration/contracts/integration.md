# Integration boundary and finding register

## Environment contract

Extend .env.example. Use strict true/false for VITE_USE_MOCKS, absent means false. VITE_MOCK_ROLE defaults to anonymous and accepts anonymous, employee or owner only in mock development. Ignore it elsewhere. BACKEND_TARGET is server-only, defaults when absent to http://localhost:8080 and is used only in live development. Require an absolute HTTP(S) origin with host and valid port. Reject explicit empty input, credentials, non-root paths, query, fragment and malformed values before serving. Report the key without its value.

Forward only /api and descendants, preserving path, query, body, cookies, headers, statuses and binary content. Keep API failures out of SPA fallback. No mock bridge, worker asset or proxy target in production. Use a fresh origin or browser profile for deployment checks.

## Operation comparison

[Backend summary](../../../API.md) and [frontend schemas](../../../docs/api/) agree on the following headline inputs and successes. Paths below follow /api. Exact errors, constraints and fields remain governed by the named *.openapi.yaml files. For each operation record any deviation against that file, including parameters, request, status, headers, response, errors and role. No new endpoint or contract approval.

| Schema and access | Operation and input | Expected success and negative checks |
| --- | --- | --- |
| authentication, public | GET auth/csrf, POST auth/login (username, password) | 200 token, 200 account + expiresAt, invalid credentials 401 |
| authentication, both | GET auth/me, POST auth/logout, no body | 200 same session shape, 204 empty, missing session 401 |
| authentication, public POST auth/recovery/ | requests (email), verify (token), reset (token, password, passwordConfirmation) | 202 retryAfterSeconds, 200 accountHint, 204 empty. Check 410, 422, 429 |
| today, both | GET today | 200 totals, alerts, chart, role-safe recommendations |
| stock, both | GET products (optional search/category), GET products/{id} | 200 active list and counts, detail with supplier, batches and movements, missing ID 404 |
| receipt, both | POST receipts (productId, quantity, receivedDate, optional expiryDate) | 201 batch and movement IDs, metrics, invalid quantity/date 422 |
| shift, both | POST shift-close (items with productId, usedQuantity, spoiledQuantity) | 200 timestamp, operator and counts, invalid quantities 422 |
| purchase, Owner | GET purchase, GET purchase/csv | 200 supplier groups or empty, UTF-8 attachment. Reject invalid headers or error downloads |
| products, Owner | POST products, PUT products/{id} (name, category, unit, supplierId, packageSize, initialDailyConsumption, optional defaultShelfLifeDays), DELETE products/{id} without body | 201/200 summaries, 204 archive, validation 422 |
| suppliers, Owner | GET suppliers, POST suppliers, PUT suppliers/{id} (name, phone, deliveryDays, optional deliveryNote), DELETE suppliers/{id} without body | 200 items, 201/200 supplier, 204 archive, validation 422, active references 409 |

Require credentials throughout and current X-XSRF-TOKEN on every POST/PUT/DELETE. Check JSON, no-store, empty 204 and CSV according to each schema. Validate application/problem+json, codes and field errors. Distinguish SESSION_REQUIRED from INVALID_CREDENTIALS and FORBIDDEN from CSRF_REJECTED. Test anonymous denial and Employee denial of every Owner operation with valid proof where applicable.

## Authentication retry boundary

Apply the [maintainer decision](../spec.md#maintainer-decision-on-csrf-retries) only to Feature 002 POST login, logout, recovery request/resend, verification and reset where the approved contract guarantees rejection before execution. Validate the 403 problem and exact `CSRF_REJECTED` code. Renew via GET /api/auth/csrf in the unchanged session before one retry. Never infer non-execution from status alone. No shared transport retry or business mutation retry.

## Open findings

Sources are [differences](../../../API-DIFFERENCES.md), [backend summary](../../../API.md), [approved handoff](../../../docs/api/backend-handoff.md) and [FR-008](../spec.md#functional-requirements). All runtime outcomes are unverified. Paths and roles inherit the table above.

| ID and responsibility | Evidence, risk and required action | Reproduction or closure |
| --- | --- | --- |
| F1 frontend compatibility | vite.config.js lacks a proxy. Live requests can reach HTML. Add validated routing and isolation. | Switch mock → A → B → mock and inspect counts. |
| C1 backend configuration | POST login defaults to zapasok-session. HTTPS protection unproven. Recovery requests need frontend origin and delivery. | Inspect HTTPS Set-Cookie for __Host-zapasok-session, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain or persistence. Verify controlled mailbox link origin. |
| B1 backend code | POST login and GET me report an unenforced 12-hour cutoff, risking extended access. Enforce absolute and 30-minute idle limits. | Stay active past deadline. Compare idle sessions with polling, failures and successful business operations. Only successful authenticated business work refreshes idle within cutoff. |
| B2 backend code | POST recovery/reset documents requesting-session invalidation only. Other sessions could survive. Require atomic consumption, password change and account-wide revocation. | Reset with two sessions and unrelated control. Both affected sessions must fail, control survives, reuse fails. |
| B3 backend code | POST login trims and lowercases, risking inconsistent lookup. Require Unicode 15.1 whitespace trim and full default folding without normalization, reserve @ in provisioning. | Compare provisioned Unicode variants and username-only login. |
| A1 backend team agreement | All seven business schemas remain provisional. API.md mentions a Today banner without proving Employee omissions. Potential disclosure blocks secure acceptance. | Confirm each operation with maintainers. Compare raw Employee GET today, products and products/{id} against Owner with recommendations. Any restricted field at any depth requires backend code correction and retest even if rejected by UI. |
| R1 integration testers and backend team | Summary omits exact runtime guarantees. Incorrect responses could break access or recovery. | If pre-mutation rejection is unproven, suppress retry and document the affected operation for backend confirmation. Probe all rows for shapes, headers, role enforcement and errors. Check logout 401/403, input limits, 413/429/503, matching retry header/body, token and hint formats, issuance after delivery acceptance and prior-token survival on issuance failure. Obtain agreement for guarantees tests cannot prove. |
