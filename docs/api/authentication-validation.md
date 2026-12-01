# Shared authentication validation corpus

The [JSON corpus](authentication-validation.json) publishes planning vectors for both JavaScript and Java. It transcribes the examples from the [data model](../../specs/002-authentication/data-model.md#shared-rules-and-test-vectors) and adds recovery-address examples derived from the proposed ASCII dot-atom rules in [research](../../specs/002-authentication/research.md). The vectors exercise behavior common to both runtimes. They do not establish a Unicode version, legacy line-break policy, or final internationalized-address policy.

- For `username` and `recovery_email`, compare the resulting canonical key with `key`, where JSON null means rejection. Username keys are evaluated by the backend identity rules.
- For `legacy_password`, compare the input outcome with `expected` and check accepted values are preserved exactly. The corpus does not predict credential matches.
- For `reset_password`, use `input` as the confirmation when `confirmation` is omitted. Compare the validation outcome with `expected` and check accepted values are preserved exactly. Treat the lone surrogate case as invalid Unicode even if the input parser accepts its JSON escape. Expected outcomes here describe validation rules. The OpenAPI document defines the wire-level status and field codes.

The feature review covers username trimming and case-insensitive lookup and exact legacy password handling (FR-002), recovery email validation and the 60-second minimum retry (FR-003 and FR-004), token lifetime and invalidation (FR-005), Unicode reset-password rules and masking (FR-006), reset revocation (FR-007), and cookie-based sessions and CSRF (FR-009 and FR-011). The approval record pins the reviewed specification so edits require another consistency review.

Run this corpus against the actual JavaScript and Java validators before opening T001. Record commands, runtime versions, outcomes and corpus digest in the [approval record](authentication-approval.json). Standalone OpenAPI validation and JSON parsing do not measure JS/Java validator parity.
