# Single-task implementation / repair
Read AGENTS.md, constitution, the active feature's spec, plan, research, data model,
contracts, quickstart, tasks and progress. Inspect the actual task below and the
existing diff. Implement ONLY this task. A new session may be repairing its previous
attempt. Preserve legitimate earlier work. Run every exact task verification,
including expected-negative probes, measurements, and applicable already-configured
quality gates. Preserve browser screenshot evidence before each subsequent run:
copy test-results and playwright-report (or configured equivalents) to distinct
subdirectories of the supplied evidence directory. Record actual paths/results.
Use noninteractive finite commands, own and stop only your servers. Do not use
sudo, force dependency resolution, modify approved docs, approved baselines,
controller/config/prompts, Git state, or any other task. Do not commit/push.
Never edit tasks.md or progress.md: the controller owns them in loop mode.
The loop controller alone marks completion after independent checks and review.
If requirements conflict, approval is needed, or a command is blocked, report it
instead of inventing results. Never adopt or overwrite visual baselines.
Return the requested structured result with real commands and their outcomes,
not just an assertion that checks passed. Stop after this task.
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