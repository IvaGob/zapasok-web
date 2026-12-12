# Shift data and outcomes

- **Row** — Key by active Stock product ID. Show name, current balance and unit (кг, л, шт). Keep used and spoiled text separately. Blank means absent, including after clearing. Zero is a placeholder until entered. Count a row once if either field is populated. Count positive valid spoilage once.
- **Submission** — Require a nonempty subset. Parse nonnegative finite decimal values with comma or point. Reject malformed entries before sending. Default only the missing companion to zero. Preserve explicit zero pairs. Send one ordered items array and keep its product IDs for zero-based error mapping. No receipt minimum, integer-only rule or local availability decision.
- **View** — Loading, empty and failed reads prevent save. Offer read retry on failure. In editing, lock submission before acquiring proof. Scope drafts and responses to the current authenticated session.

| Save result          | UI behavior                                                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-dispatch failure | Explain nothing was sent and retain entries for explicit retry.                                                                                                                                                                                    |
| Definite rejection   | Preserve correctable entries. Map indexed fields through submitted IDs, including skipped display rows. Explain combined availability for excess. Show unindexed errors at form level. Preserve protected 401 invalidation and 403 proof handling. |
| Uncertain            | After dispatch, loss, ambiguous server failure or malformed confirmation, warn in Ukrainian, block replay of this draft and link to Stock and movement history. Never retry automatically.                                                         |
| Confirmed            | Require valid 200 JSON with closing instant, operator and integer counts consistent with submitted positions and positive spoilage. Retire the draft and show returned results. A later read failure offers read retry only.                       |

## Shared fixture rules

Use Feature 005's createMockInventory per isolated session/test. Stage affected changes until all rows pass. For touched list-only products represent any unmodelled opening balance once, preserving receipt batches. In fixtures consume earliest expiry first, then batch ID, usage before spoilage. Append one movement per positive batch deduction with operator and time. Keep list and detail balances consistent.

Reflect affected Today alerts and summary/bell counts, including newly low products. Protect unrelated entries with overlapping fixture IDs and preserve Employee redaction. Use deterministic test data for affected metrics. Leave production deductions, validation, FEFO, history and forecasting to the service.
