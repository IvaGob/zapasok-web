# zapasOk API reference

The local base URL is `http://localhost:8080`. Send JSON request bodies with `Content-Type: application/json`. Successful responses use JSON except for the CSV download and `204 No Content` responses. API responses use `Cache-Control: no-store`.

## Authentication and authorization

Spring Security authenticates users against the database through a DAO authentication provider and a delegating password encoder. It trims and lowercases usernames for lookup and stores the authenticated security context in a server-side HTTP session.

The session ID is carried in the `zapasok-session` cookie, which defaults to `HttpOnly`, `SameSite=Lax`, and `Path=/`. The cookie name and `Secure` flag can be configured for HTTPS deployments. The default idle timeout is 30 minutes. Login also records an `expiresAt` timestamp 12 hours in the future by default. The current server implementation uses this timestamp for reporting and does not enforce it as an absolute cutoff.

Public operations are available before login. Operations marked **Employee or Owner** accept either authenticated role. Operations marked **Owner** require an owner session. Spring Security uses `ROLE_EMPLOYEE` and `ROLE_OWNER` internally. Session JSON reports `Employee` or `Owner`.

### Sign in and make authenticated requests

1. Call `GET /api/auth/csrf`. Keep the session cookie and read `token` from the response body.
2. Call `POST /api/auth/login` with the session cookie, the token in the `X-XSRF-TOKEN` header, and `username` and `password` in the JSON body.
3. Keep the updated cookie. Login rotates the session ID and clears the previous CSRF token. Call `GET /api/auth/csrf` again to get a token for subsequent write requests.
4. Send the current cookie on authenticated requests. Every listed POST, PUT, and DELETE requires a matching CSRF token, including public login and recovery calls. GET requests need no CSRF header.
5. Call `POST /api/auth/logout` with the cookie and CSRF token to invalidate the session and clear the cookie.

Login and `GET /api/auth/me` return the same response shape.

```json
{
  "account": {
    "username": "example-user",
    "role": "Owner"
  },
  "expiresAt": "2026-12-13T20:00:00Z"
}
```

## Endpoints

### Authentication and password recovery

| Method | Path | Access | JSON input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/auth/csrf` | Public | — | `200` with `token` |
| POST | `/api/auth/login` | Public | `username`, `password` | `200` with account and session expiry |
| GET | `/api/auth/me` | Employee or Owner | — | `200` with account and session expiry |
| POST | `/api/auth/logout` | Employee or Owner | — | `204` |
| POST | `/api/auth/recovery/requests` | Public | `email` | `202` with `retryAfterSeconds` |
| POST | `/api/auth/recovery/verify` | Public | `token` | `200` with a masked email in `accountHint` |
| POST | `/api/auth/recovery/reset` | Public | `token`, `password`, `passwordConfirmation` | `204` |

The recovery request returns the same acceptance response for known and unknown emails. For known emails, the service sends a link to `/reset-password?token=…` on the configured frontend origin. The default cooldown is 60 seconds per email, and tokens expire after 60 minutes. Issuing a new token supersedes earlier unused tokens. Verification leaves the token usable for reset.

A successful reset consumes the token, updates the password hash, and clears the CSRF token in the request session. It also invalidates that session if it belongs to the account being reset. The new password must match its confirmation, have 8–128 Unicode code points, and contain at least one non-whitespace character and at least one character outside the decimal digit category.

### Dashboard and inventory

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/today` | Employee or Owner | — | `200` with totals, expiry and stock alerts, the purchase banner, and the consumption chart |
| POST | `/api/receipts` | Employee or Owner | `productId`, `quantity`, `receivedDate`, optional `expiryDate` | `201` with batch and movement IDs and updated stock metrics |
| POST | `/api/shift-close` | Employee or Owner | `items` array of `{ productId, usedQuantity, spoiledQuantity }` | `200` with timestamp, operator, and processed and spoiled item counts |

Receipt dates use `YYYY-MM-DD`. Quantity must be at least `0.001`. A supplied expiry date must be on or after the receipt date. Shift close requires at least one item and nonnegative quantities. It deducts stock using first-expired, first-out (FEFO).

### Products

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/products` | Employee or Owner | Optional `search` and `category` query parameters | `200` with active products, total count, and attention count |
| GET | `/api/products/{id}` | Employee or Owner | Product ID | `200` with product details, supplier, FEFO batches, and recent stock movements |
| POST | `/api/products` | Owner | Product body | `201` with the created product summary |
| PUT | `/api/products/{id}` | Owner | Product ID and product body | `200` with the updated product summary |
| DELETE | `/api/products/{id}` | Owner | Product ID | `204` after soft deletion |

The product body requires `name`, `category`, `unit`, `supplierId`, `packageSize`, and `initialDailyConsumption`. The `defaultShelfLifeDays` field is optional. Categories are `DAIRY`, `COFFEE`, `BAKERY`, `SYRUPS`, `PACKAGING`, and `GROCERY`. Units are `KG`, `L`, and `PCS`.

### Suppliers

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/suppliers` | Owner | — | `200` with active suppliers in `items` |
| POST | `/api/suppliers` | Owner | Supplier body | `201` with the created supplier |
| PUT | `/api/suppliers/{id}` | Owner | Supplier ID and supplier body | `200` with the updated supplier |
| DELETE | `/api/suppliers/{id}` | Owner | Supplier ID | `204` after soft deletion |

The supplier body requires `name`, `phone`, and `deliveryDays`. The `deliveryNote` field is optional. Archiving a supplier with active products returns `409 Conflict`.

### Purchasing

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/purchase` | Owner | — | `200` with recommended orders grouped by supplier |
| GET | `/api/purchase/csv` | Owner | — | `200` with a UTF-8 CSV attachment |

## Error responses

Application errors use `application/problem+json`. The `code` field identifies the error. When present, `fieldErrors` provides field-level validation details.

| Status | Meaning |
| --- | --- |
| `400 Bad Request` | Malformed JSON or invalid parameter type |
| `401 Unauthorized` | `SESSION_REQUIRED` for a missing or expired session, or `INVALID_CREDENTIALS` for a rejected login |
| `403 Forbidden` | `FORBIDDEN` for insufficient permissions or `CSRF_REJECTED` for a missing or invalid CSRF token. A write request can fail CSRF validation before the authorization check. |
| `404 Not Found` | Referenced resource unavailable |
| `409 Conflict` | A supplier still has active products |
| `410 Gone` | `RECOVERY_LINK_UNUSABLE` for an invalid, expired, used, or superseded recovery token |
| `415 Unsupported Media Type` | Unsupported body content type |
| `422 Unprocessable Content` | Validation or business rule failure |
| `429 Too Many Requests` | `RATE_LIMITED` when the recovery request cooldown applies. See the `Retry-After` header and `retry.retryAfterSeconds` in the response body. |
| `500 Internal Server Error` | Unexpected application failure |

## Browser routes

The static entry page is available at `/` and `/index.html`. Public GET requests to `/login`, `/forgot-password`, `/forgot-password/sent`, `/reset-password`, `/reset-password/done`, `/stock`, `/stock/{id}`, `/receive`, `/shift`, `/purchase`, `/products`, and `/suppliers` forward to `/index.html`. The reset page adds `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. API calls from these pages follow the access rules above.

## OpenAPI schemas

- [Authentication](src/main/resources/openapi/openapi-auth.yaml)
- [Today dashboard](src/main/resources/openapi/openapi-today.yaml)
- [Receipts](src/main/resources/openapi/openapi-receipt.yaml)
- [Shift close](src/main/resources/openapi/openapi-shift.yaml)
- [Products](src/main/resources/openapi/openapi-product.yaml)
- [Suppliers](src/main/resources/openapi/openapi-supplier.yaml)
- [Purchasing](src/main/resources/openapi/openapi-purchase.yaml)
- [Shared types and errors](src/main/resources/openapi/common-components.yaml)
