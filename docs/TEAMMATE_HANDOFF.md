# Teammate handoff

Repository: https://github.com/itsyunnie/pipkeep

Use the README's first-time setup. This is a local, manual Alpha with keyword search. No paid service or credential is needed. Each computer keeps its own `.data/` library; do not commit personal screenshots, records or `.env.local`.

## First independent test

These are instructions, not completed test results. The teammate should record their own observations.

1. Note your OS, `node --version`, `pnpm --version` and `git rev-parse --short HEAD`.
2. Install from the lockfile, seed the fictional examples and start the app. Confirm seven labeled samples appear in a fresh library.
3. Save a fictional note such as "Alex recommended Cedar Cafe in Palo Alto for quiet reading." Confirm its original is visible before organizing it. Enter supported fields, save, reload and find it by `Alex Cedar`.
4. Edit the fields and confirm the original note stays unchanged. Search unrelated words and inspect the no-result message.
5. Upload a non-sensitive JPG/PNG. Reopen the record and check the original image. Try an invalid file and confirm an understandable error without a new record.
6. Stop and restart the server. Check your saved records remain. Delete one disposable test record and confirm it disappears from browse/search.
7. At a narrow/mobile window, check capture, editing and scrolling; use Tab and Escape in a dialog. Without a model key, manual organization should remain available and no AI output should be invented.
8. With Google Chrome installed, run `pnpm typecheck`, `pnpm test:coverage`, `pnpm test:e2e` and `pnpm build`. Compare to the recorded baseline of 60 unit tests and 6 browser scenarios; report actual failures rather than marking the baseline as your own result.

Save observations in a GitHub issue with: commit, OS/tool versions, steps, expected result, actual result, reproducibility and a screenshot when useful. Use synthetic data and exclude keys or personal messages. Link the issue to the relevant PIP task in the [Notion backlog](https://app.notion.com/p/41f30087c80340b1b3cc0bfbb1b37230?pvs=204); `docs/backlog.md` is the readable export if Notion access is unavailable.

## Real collaboration from this point onward

1. Agree who owns a small task and update its assignee/status in the backlog. Current assignments are proposed responsibilities until the team confirms them.
2. Start from updated `main` and create a task branch, for example `git switch -c codex/pip-07-live-extraction`.
3. Make the change, run relevant checks and commit it under your own GitHub identity. State where Codex assisted and what you personally verified.
4. Push the branch and open a pull request to `main`. Fill in the included PR template with the task link, changed behavior, actual checks and open limitations.
5. The other teammate reads the diff, tries the change, leaves specific review feedback and approves only after reviewing. Resolve findings, then merge and link the PR as task evidence.

The initial Alpha was produced with Codex assistance. Its existing implementation commit and automated review are not evidence that either teammate performed a human code review. Do not backdate reviews, split work into invented human contributions, or count an unrun checklist as a pass. There is no claimed course requirement for a fixed PR count.

## Result template

```text
Tested by / date:
Commit:
OS / Node / pnpm:
Manual steps completed and findings:
Automated commands actually run and results:
Bugs / issue links:
Code personally reviewed / PR link (if any):
AI assistance used:
Remaining questions:
```
