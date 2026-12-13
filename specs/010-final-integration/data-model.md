# Integration state and evidence

No new persisted application data. Keep business models from Features 003–009.

| Entity | Fields and rules | Lifecycle |
| --- | --- | --- |
| Environment selection | Execution context, mock flag, mock-only seed role, validated live development origin. Exactly one transport per run. | Resolve at startup → reject invalid input or await worker readiness / live clearance → mount. Restart and reload to switch. Production always uses its own origin. |
| Session | Existing provider generation, pending/anonymous/authenticated identity, account username, Employee or Owner, UTC deadline, session-bound in-memory proof. Browser manages cookies. | Discover → authenticate or remain anonymous. Rotation invalidates proof. Reset reconciles identity. Confirmed logout or session loss clears identity. Cancel stale reads and invalidate prior role data on change. |
| Write attempt | Operation, session generation, proof availability, dispatch state and validated outcome. | Missing proof stops dispatch. Dispatch once → confirmed, rejected or uncertain. Only [eligible authentication rejection](spec.md#maintainer-decision-on-csrf-retries) permits fresh proof in the same generation → one final attempt. After uncertainty inspect server state before a manual retry. |
| Finding | ID, operation and role, expected vs documented or observed behavior, source, reproduction, impact, classification, owner and required resolution. | Link one finding to many checks. Close only with applicable agreement and evidence. |
| Check result | Run/date, revision, controlled or live environment, role, scenario, expected, observed, status, reason and sanitized evidence reference. | Passed requires observation. Failed means mismatch, blocked means missing prerequisite, unverified means no evidence yet. Keep prior results when rerunning. |

Aggregate frontend and live results independently using [plan.md](plan.md). Never record cookies, credentials, reset URLs, proof, raw payloads or personal data.
