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
