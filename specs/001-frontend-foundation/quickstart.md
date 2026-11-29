# Planned Setup and Validation

These commands describe the implemented foundation's expected workflow.

## Setup and Run

1. Use the documented Node 24.15.0 and npm 11.12.1 environment. Run `npm ci` from the repository root after the lockfile is available.
2. Prepare the lockfile-pinned Playwright Chromium via `npm exec -- playwright install chromium`. Provision browser system libraries ahead of verification using the commands in [research.md](research.md#repeatable-verification). Treat browser installation as setup.
3. Run `npm run dev` and open the reported URL. Confirm the Ukrainian public shell loads with the backend stopped. On a POSIX shell, launch using `VITE_USE_MOCKS=true npm run dev` to enable browser interception. Use the launch-scoped role fixture configuration documented at implementation time.
4. Run `npm run build`, then `npm run preview` and open the reported URL. Check a public deep link, an anonymous protected route and an unknown route. Use a static host with SPA fallback for deployment.

## Verification

Run `npm run verify` once all tooling and approved baselines exist. The [command contract](contracts/interfaces.md#npm-commands) lists individual commands. Browser verification starts and stops its own servers. For standalone visual verification use the reference environment and compare against approved baselines only.

- Check all 39 route/session combinations, both navigation layouts, representative unmatched URLs for each session, and the reset token query.
- Exercise HTTP fixtures for success, empty results, validation errors, unauthorized, forbidden, server and transport failures. Inspect credentials, matching and nonmatching CSRF rules, absent token behavior and 401 handling.
- Check a synthetic browser HTTP response and the development flag matrix with fresh contexts. Run isolated previews from both a normal flagged build and a development-override build. Inspect emitted module metadata and worker assets, and verify no worker registration, no protected-route access as a fixture role, and no mock credentials in localStorage.
- Capture desktop and mobile screenshots against deterministic fixtures. Review both against the design system, including keyboard access and Ukrainian text. Report accessibility conflicts for human resolution. Put candidates in `.visual-candidates/` and record their hashes. A human reviews and adopts approved images. Use the same capture helper for read-only comparison and confirm approved image hashes stay unchanged. On a mismatch, retain the approved image and report the diff.

## Bootstrap and Loop Evidence

Use each task's bounded check as soon as its prerequisites exist. For the infrastructure-only entry, use the locked install, build and short HTTP smoke checks. Configure Playwright against test-owned content before the first rendered shell. Capture both viewport attachments in the first shell task and every subsequent UI task. Run computed-style and font checks inside the Playwright process that owns the servers. For each later tool, run its script against a real input or test as part of configuring it. Track unconfigured checks as pending with their planned setup task. A failing or unavailable applicable check keeps the selected task incomplete. Once all suites and approved baselines exist, run the strict combined verification.

The future Python controller can run npm commands from the repository root and consume stdout, stderr and process exit status. Set finite process timeouts, including room for browser startup and cleanup. Record the selected task, command, outcome and any blocked verification in the existing progress workflow. The controller itself remains outside this feature.
