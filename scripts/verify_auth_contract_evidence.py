"""Verify the recorded T001 evidence against the published bytes without writing files."""

import hashlib
import json
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parents[1]
FEATURE = "002-authentication"
API = Path("docs/api")
CONTRACT = API / "authentication.openapi.yaml"
CORPUS = API / "authentication-validation.json"
APPROVAL = API / "authentication-approval.json"
SPEC = Path("specs") / FEATURE / "spec.md"
APPROVED_FILES = (CONTRACT, CORPUS, API / "authentication-validation.md", API / "backend-handoff.md")
VALIDATION_FILES = {
    "openapi": CONTRACT,
    "backend_openapi": CONTRACT,
    "javascript_corpus": CORPUS,
    "java_corpus": CORPUS,
}


def read_object(path, errors):
    try:
        data = json.loads((ROOT / path).read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    errors.append(f"Missing or invalid JSON object: {path}")
    return {}


def file_digest(path, errors):
    try:
        return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()
    except OSError:
        errors.append(f"Cannot read required file: {path}")
        return None


def has_text(value):
    return isinstance(value, str) and bool(value.strip())


def verify():
    errors = []
    record = read_object(APPROVAL, errors)
    if record.get("feature") != FEATURE:
        errors.append(f"Approval record must identify {FEATURE}")

    agreement = record.get("agreement")
    for party in ("frontend", "product", "backend"):
        if not isinstance(agreement, dict) or not has_text(agreement.get(party)):
            errors.append(f"Missing confirmation of {party} agreement")

    recorded_digests = record.get("sha256")
    digests = {path: file_digest(path, errors) for path in APPROVED_FILES}
    for path, actual in digests.items():
        if actual is not None and (
            not isinstance(recorded_digests, dict) or recorded_digests.get(path.as_posix()) != actual
        ):
            errors.append(f"Missing or mismatched approved SHA-256: {path}")

    # The validation guide documents the reviewed FR mapping. Any specification change
    # invalidates that review and requires the maintainer to review the exact files again.
    spec_digest = file_digest(SPEC, errors)
    if spec_digest is not None and record.get("reviewed_spec_sha256") != spec_digest:
        errors.append(f"Feature consistency review is missing or stale: {SPEC}")

    corpus = read_object(CORPUS, errors)
    if corpus.get("format_version") != 1:
        errors.append("Missing or unsupported shared validation corpus version")
    for section in ("username", "recovery_email", "legacy_password", "reset_password"):
        cases = corpus.get(section)
        if not isinstance(cases, list) or not cases:
            errors.append(f"Missing shared validation cases for {section}")

    validation = record.get("validation")
    for name, path in VALIDATION_FILES.items():
        evidence = validation.get(name) if isinstance(validation, dict) else None
        if not isinstance(evidence, dict) or not all(
            has_text(evidence.get(field)) for field in ("command", "toolchain", "result")
        ) or type(evidence.get("exit_code")) is not int or evidence["exit_code"] != 0:
            errors.append(f"Missing passing validation evidence: {name}")
        elif digests[path] is None or evidence.get("sha256") != digests[path]:
            errors.append(f"Validation evidence for {name} does not match {path}")

    return errors


if __name__ == "__main__":
    failures = verify()
    if failures:
        for failure in failures:
            print(f"auth-contract-evidence: {failure}", file=sys.stderr)
        sys.exit(1)
    print("auth-contract-evidence: published files match recorded agreement, validation and spec review")
