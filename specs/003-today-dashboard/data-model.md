# Today Data Model

The [OpenAPI proposal](../../docs/api/today.openapi.yaml) defines the wire fields and types.

- **Snapshot** holds the business date and time zone, optional freshness timestamp, product total, three complete ordered alert arrays, and optional usage and purchase sections. Use the supplied group and bell counts, which match the returned row counts.
- **Alert rows** identify products and applicable batches. The UI formats supplied dates, quantities, units, statuses, and stock coverage. An absent coverage forecast is unavailable. An overdue day count of zero represents a batch expiring today. Keep backend ordering.
- **Featured usage** identifies one product and unit, with 14 dated amounts and one seven-day average. A missing series is unavailable. Use backend amounts for labels and their relative values for chart geometry.
- **Purchase summary** exists for a ready Owner list. An absent summary hides the banner and action. The backend omits all purchase recommendations from Employee snapshots, and the view also gates purchase content by role.
- **View state** moves from loading to a ready snapshot, access denied, or a recoverable error. A ready snapshot may have empty groups. Retry requests a fresh snapshot. Session invalidation follows the existing login redirect.
