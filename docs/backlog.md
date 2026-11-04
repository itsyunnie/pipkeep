# Pipkeep task backlog

The source of truth is the native Notion task database. This repository copy is a status export for review and portability, not a screenshot of the Notion interface.

- [Project workspace](https://app.notion.com/p/40dd431d253c812b8537eae25c797e7e?pvs=204)
- [Task database](https://app.notion.com/p/41f30087c80340b1b3cc0bfbb1b37230?pvs=204) — choose **Delivery board** for the Kanban view or **Alpha checklist** for the Alpha-only table.
- Native board view ID: `view://40dd431d-253c-812a-927b-000cc6652885`
- Native Alpha table view ID: `view://40dd431d-253c-8105-a03b-000c74da3097`

## Snapshot — 3 November 2026

20 tasks: 8 Done, 3 In Progress, 9 To Do. Every task has Title, Description, Status, Priority, Assignee, Milestone (Alpha or Final), acceptance criteria and evidence.

Alpha (PIP-01 to PIP-11): local setup, saving records with their originals, capture, edit/delete, keyword search, responsive UI, the optional model adapter and the test suite are Done. Demo screenshots, the Alpha report and this board are In Progress until the Nov 5 submission.

Final (PIP-12 to PIP-20): login and user data, semantic search, model and search evaluation, final report and demo, cloud storage, real-example extraction test, CI, deployment and user testing. All To Do; each has a GitHub issue with the same PIP number.

Development checks on Nov 3 (fresh clone): typecheck, 60 unit tests, 6 Playwright tests and production build pass. These are software checks, not the 60-source/60-query quality evaluation from the spec, which is PIP-14.

## Ownership

Yiyun Yu owns UX and core application development (interface, capture, CRUD). Yuxuan Xia owns search, extraction, QA and evaluation. Cloud integration and final delivery are shared. Implementation uses Codex and Claude Code; the task owner reviews what the tools produce, and the other teammate reviews the pull request. The Human review field on each task stays Pending until that review has actually happened.

## Updating

Move a task to Done only after its acceptance criteria have been checked and Evidence records the actual commands, screenshots, PR links or other results. Refresh `backlog.csv` and `backlog.json` after status changes. The board is viewable by anyone with the link.
