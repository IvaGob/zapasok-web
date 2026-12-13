# Shared authentication validation corpus

The [JSON corpus](authentication-validation.json) exercises the maintainer-approved [authentication policies](backend-handoff.md#maintainer-approved-observable-policies) in JavaScript and Java. Both checkers use the pinned Unicode 15.1.0 fixture in `scripts/auth-contract/unicode-15.1.0.tsv`. It contains C and F case folds, White_Space ranges, and General_Category Nd ranges derived from CaseFolding.txt, PropList.txt, and UnicodeData.txt in the official Unicode 15.1.0 Character Database. The fixture supports validation evidence and is outside the frontend runtime.

- `username` and `recovery_email` compare canonical keys. JSON null means rejection.
- `recovery_mask` compares the display mask derived from a validated submitted address. `account_hint` checks the exact wire shape. `recovery_token` requires canonical unpadded base64url for exactly 32 bytes. JSON null means rejection.
- `legacy_password` checks nonempty captured input and exact preservation. Credential matches and legacy production data compatibility are outside these vectors.
- `reset_password` defaults confirmation to the input when omitted. It checks Unicode validity, scalar count, CR/LF, composition and exact confirmation. Accepted values are checked for exact preservation. The OpenAPI contract defines wire status and field codes.

Run both checkers from the repository root.

```sh
node scripts/auth-contract/check.mjs docs/api/authentication-validation.json
java scripts/auth-contract/Check.java docs/api/authentication-validation.json
```

The [approval record](authentication-approval.json) ties the executed commands, runtimes and results to the corpus digest and identifies the pinned data. Frontend and backend runtime conformance remains distinct from this reference-corpus evidence.
