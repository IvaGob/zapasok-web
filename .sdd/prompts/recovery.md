# Root-cause recovery for one task
Read the selected task, its acceptance criteria and relevant approved sources.
Use the failure summaries, fingerprints, reviewer blockers, command evidence and
current diff to identify the root cause. Inspect specific local files or logs
as needed. Preserve valid changes. Repair only the selected task, then report the
root cause, changes, actual validation evidence and any remaining blockers in
the requested schema. The controller independently verifies and reviews changes.

Do not modify the controller, configuration, prompts, protected specifications,
tasks or progress, acceptance criteria, or approved visual baselines. Do not
weaken tests, waive verification or review failures, approve checkpoints, or
fabricate evidence. Do not commit, push, change the index, or run destructive Git
commands. Report conflicts, external blockers and human decisions explicitly.

TOKEN EFFICIENCY

- Read only files directly relevant to the selected task.
- Use targeted searches instead of reading entire documents.
- Avoid repeatedly reading unchanged files.
- Avoid unnecessary repository-wide exploration.
- Run targeted tests during implementation.
- Leave full project verification to the controller,
  unless a specific acceptance criterion requires otherwise.
- Do not read complete successful verification logs.
- Inspect only relevant failures and diagnostic excerpts.
- Review the selected task diff and its relevant dependencies.
- Do not repeat checks already supported by reliable evidence.
- Preserve all acceptance criteria and security requirements.
- Stop when the selected task satisfies its acceptance criteria.
- Do not implement unrelated improvements.
- Keep summaries and recovery feedback concise.

## STRUCTURED OUTPUT CONTRACT

- Return only the required structured JSON result.
- Use the exact selected task ID in task_id.
- Never include descriptions or explanations in task_id.
- PASS requires empty blockers and non-empty evidence.
- For manual_baseline tasks, return PASS when the preliminary
  requirements are satisfied.
- Expected human baseline adoption is handled by the controller.
  It is not a blocker or a reason to return NEEDS_APPROVAL.
- Report genuine unresolved blockers normally.
- Keep the summary concise.s
