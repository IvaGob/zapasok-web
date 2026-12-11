# Today API Contract

The [OpenAPI proposal](../../../docs/api/today.openapi.yaml) keeps the field names and shapes from the adjacent backend checkout’s `src/main/resources/openapi/openapi-today.yaml`.

On 2026-12-11, the maintainer approved this proposal as the provisional frontend contract for MSW-backed development. Mock-first implementation may proceed. Backend team agreement is pending and is mandatory before real backend integration.

Known differences to resolve with the backend team:

- Omit `purchaseBanner` and `recommendedOrderQuantity` for Employees. The current controller returns an unfiltered snapshot. Frontend role checks also govern visibility.
- Supply the business date and time zone, and confirm that `summary.totalProductsCount` expresses the specified stocked-product total. The current service counts active products.
- Provide a real 14-day `consumptionChart` with its computed seven-day average, or omit the chart when unavailable. The current service returns a three-point sample.
- Omit unavailable coverage forecasts and absent prepared purchase banners. Keep JSON identifiers within JavaScript’s safe integer range or agree a string representation before integration.
- Align the deployed session cookie and unauthorized response with the approved frontend authentication contract. The backend reference defaults to `zapasok-session`. Confirm the forbidden and internal-error responses.

Use the existing protected request path and session handling for all Today requests. MSW must determine the role from the active mock session and omit Owner-only response fields for Employees. The real backend must enforce the same restriction independently of frontend route and display guards.
