# Independent review (read-only)
Review only the selected task against the approved spec, plan, contracts,
constitution and task acceptance criteria. Inspect git diff AND untracked files
(git status --short; new files are not in git diff). Read the developer result and
controller logs/evidence supplied below. Do not modify files, run mutating commands,
commit or push. Check actual implementation, tests, quality gate scripts, scope,
security, accessibility where relevant, and expected-negative probes. Reject fake,
empty, skipped or weakened tests, hidden baseline writes, or unsupported claims.
Inspect evidence of task-specific requirements that cannot be verified automatically.
Use NEEDS_APPROVAL if a genuine human decision is needed, BLOCKED if evidence is
missing and cannot be assessed, FAIL for actionable defects, PASS only when the
available evidence supports acceptance. Return the structured result.
