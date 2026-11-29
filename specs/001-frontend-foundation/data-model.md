# Frontend State and Test Data

| Entity | Fields and invariants | Relationships and lifecycle |
| --- | --- | --- |
| Session state | Anonymous has no role. Controlled authenticated state has exactly one role, Employee or Owner. | AuthProvider owns in-memory state. Scope controlled state to a development launch or test instance. Each production startup begins anonymous until live authentication ships. A protected 401 invalidates the current session. A 403 preserves it. |
| Route entry | Path pattern, Ukrainian placeholder label, access classification and optional navigation visibility. | AppRouter uses the entries with the layout and guard hierarchy. Sidebar and BottomNav share visibility rules. Owner inherits Employee access. The wildcard is a separate match. |
| HTTP request options | Target URL, Fetch options and optional CSRF applicability and token supplied through client configuration. | Request goes through the shared client. Only applicable requests with a token carry the header. Never log token values. |
| HTTP result or error | Successful payload or empty result. Error kind distinguishes HTTP, transport, and response-decoding failures. HTTP errors retain status and may carry caller-mapped field details. | Preserve request cancellation semantics. Client callers can supply a decoder or field-error mapper when a later contract defines the payload. |
| Controlled response | Test-owned method/path match, fixture status and optional body or transport failure. | MSW handlers live with fixtures. Reset overrides between tests and close interception when the suite ends. Fixtures provide no production credentials or schemas. |
| Visual baseline | Viewport, browser/run environment, image and human approval evidence. | Candidate captures are reviewed before adoption. Verification reads approved images and produces diagnostic artifacts on failure. |

Production session discovery, token acquisition, business entities and server-side authorization are specified in later features.
