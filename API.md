# zapasOk API reference

The local base URL is `http://localhost:8080`. Send JSON request bodies with `Content-Type: application/json`. Successful responses use JSON unless the endpoint returns a CSV attachment or `204 No Content`. API responses include `Cache-Control: no-store`.

## Authentication and authorization

Spring Security authenticates a username and password against the user database through a DAO authentication provider and a delegating password encoder. The username is trimmed and lowercased for lookup. The server stores the authenticated security context in an HTTP session. The client sends the session ID in the `zapasok-session` cookie.

The default cookie uses `HttpOnly`, `SameSite=Lax`, and `Path=/`. Deployments can override the cookie name and enable `Secure` for HTTPS. The servlet session expires after 30 minutes of inactivity by default. Login also records an `expiresAt` timestamp 12 hours in the future by default. The current request handling does not enforce that timestamp as an absolute cutoff.

- **Public** endpoints can be called before login.
- **Employee or Owner** endpoints require a session belonging to either role.
- **Owner** endpoints require an owner session. Spring Security uses `ROLE_EMPLOYEE` and `ROLE_OWNER` internally. Session JSON reports the roles as `Employee` and `Owner`.

### Sign in and make authenticated requests

1. Call `GET /api/auth/csrf`. Keep the session cookie and the `token` returned in the JSON body.
2. Call `POST /api/auth/login` with the cookie, credentials in the JSON body, and the token in the `X-XSRF-TOKEN` header. Successful login rotates the session ID and clears the previous CSRF token.
3. Keep the updated cookie. Call `GET /api/auth/csrf` again before the next write request.
4. Send the current cookie on authenticated requests. Include `X-XSRF-TOKEN` on every `POST`, `PUT`, and `DELETE` listed below, including public login and recovery requests. The cookie and token must come from the same session. GET requests need no CSRF header.
5. Call `POST /api/auth/logout` with the cookie and current CSRF token to invalidate the server session and clear the browser cookie.

`GET /api/auth/me` returns the current account and `expiresAt`. Login returns the same shape.

```json
{
  "account": {
    "username": "example-user",
    "role": "Owner"
  },
  "expiresAt": "2026-12-12T08:00:00Z"
}
```

## Endpoints

### Authentication and password recovery

| Method | Path | Access | Request body | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/auth/csrf` | Public | — | `200` with `{ "token": "…" }` |
| POST | `/api/auth/login` | Public | `username`, `password` | `200` with account and session expiry |
| GET | `/api/auth/me` | Employee or Owner | — | `200` with account and session expiry |
| POST | `/api/auth/logout` | Employee or Owner | — | `204` |
| POST | `/api/auth/recovery/requests` | Public | `email` | `202` with `retryAfterSeconds` |
| POST | `/api/auth/recovery/verify` | Public | `token` | `200` with masked email in `accountHint` |
| POST | `/api/auth/recovery/reset` | Public | `token`, `password`, `passwordConfirmation` | `204` |

The recovery request returns the same acceptance response for known and unknown emails. For a known account, the service sends a link to `/reset-password?token=…` on the configured frontend origin. By default, requests are subject to a 60-second cooldown per email and tokens expire after 60 minutes. Issuing a new token supersedes earlier unused tokens. Verification leaves the token usable for reset.

A successful reset consumes the token, stores the new password hash, and clears the request session's CSRF token. If the request came from a session signed in as the account being reset, the service also invalidates that session. The password and confirmation must match. The new password must have 8–128 Unicode code points and include content beyond all whitespace or all decimal digits.

### Dashboard and inventory

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/today` | Employee or Owner | — | `200` with inventory totals, expiry and stock alerts, purchase banner, and consumption chart |
| POST | `/api/receipts` | Employee or Owner | `productId`, `quantity`, `receivedDate`, optional `expiryDate` | `201` with the new batch, movement ID, and updated stock metrics |
| POST | `/api/shift-close` | Employee or Owner | `items` array of `{ productId, usedQuantity, spoiledQuantity }` | `200` with closing timestamp, operator, and processed and spoiled item counts |

Receipt dates use `YYYY-MM-DD`. Receipt quantity must be at least `0.001`. An expiry date, when supplied, must be on or after the receipt date. Shift close requires at least one item and nonnegative quantities. It deducts stock using first-expired, first-out (FEFO).

### Products

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/products` | Employee or Owner | Optional query parameters `search` and `category` | `200` with active products, total count, and attention count |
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

The supplier body requires `name`, `phone`, and `deliveryDays`. The `deliveryNote` field is optional. Deletion returns `409 Conflict` if the supplier still has active products.

### Purchasing

| Method | Path | Access | Input | Success |
| --- | --- | --- | --- | --- |
| GET | `/api/purchase` | Owner | — | `200` with recommended orders grouped by supplier |
| GET | `/api/purchase/csv` | Owner | — | `200` with a UTF-8 CSV attachment |

## Error responses

Application errors use `application/problem+json`. Read the `code` field for the application error identifier and `fieldErrors` for field-level validation details when present.

| HTTP status | Meaning |
| --- | --- |
| `400 Bad Request` | Malformed JSON or an invalid parameter type |
| `401 Unauthorized` | `SESSION_REQUIRED` for a missing or expired session, or `INVALID_CREDENTIALS` for a failed login |
| `403 Forbidden` | `FORBIDDEN` for insufficient role permissions or `CSRF_REJECTED` for a missing or invalid CSRF token. A write request can fail CSRF validation before the authorization check. |
| `404 Not Found` | A referenced resource was not found |
| `409 Conflict` | A supplier with active products cannot be archived |
| `410 Gone` | `RECOVERY_LINK_UNUSABLE` for an invalid, expired, used, or superseded recovery token |
| `415 Unsupported Media Type` | The request body uses an unsupported media type |
| `422 Unprocessable Content` | The request failed validation or violated a business rule |
| `429 Too Many Requests` | `RATE_LIMITED` when the recovery request cooldown applies. The response includes `Retry-After` and `retry.retryAfterSeconds`. |
| `500 Internal Server Error` | Unexpected application failure |

## Browser routes

The application serves its static entry page at `/` and `/index.html`. The public GET routes `/login`, `/forgot-password`, `/forgot-password/sent`, `/reset-password`, `/reset-password/done`, `/stock`, `/stock/{id}`, `/receive`, `/shift`, `/purchase`, `/products`, and `/suppliers` forward to `/index.html`. The `/reset-password` route sets `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The API continues to enforce its own role rules when called from these pages.

## OpenAPI schemas

See the individual contracts for full request and response schemas.

- [Authentication](src/main/resources/openapi/openapi-auth.yaml)
- [Today dashboard](src/main/resources/openapi/openapi-today.yaml)
- [Receipts](src/main/resources/openapi/openapi-receipt.yaml)
- [Shift close](src/main/resources/openapi/openapi-shift.yaml)
- [Products](src/main/resources/openapi/openapi-product.yaml)
- [Suppliers](src/main/resources/openapi/openapi-supplier.yaml)
- [Purchasing](src/main/resources/openapi/openapi-purchase.yaml)
- [Shared types and errors](src/main/resources/openapi/common-components.yaml)
