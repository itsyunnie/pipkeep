# Pipkeep task backlog

The source of truth is the native Notion task database. This repository copy is a status export for review and portability, not a screenshot of the Notion interface.

- [Project workspace](https://app.notion.com/p/40dd431d253c812b8537eae25c797e7e?pvs=204)
- [Task database](https://app.notion.com/p/41f30087c80340b1b3cc0bfbb1b37230?pvs=204) — choose **Delivery board** for the Kanban view or **Alpha checklist** for the Alpha-only table.
- Native board view ID: `view://40dd431d-253c-812a-927b-000cc6652885`
- Native Alpha table view ID: `view://40dd431d-253c-8105-a03b-000c74da3097`

## Verified snapshot — 2 November 2026

10 Done; 1 In Progress; 4 To Do. All 15 tasks have Title, Description, Status, Priority, Assignee, acceptance criteria, evidence, milestone, implementation mode, and human-review status.

Done: reproducible local setup/README handoff, durable local storage/source preservation, note and screenshot capture, manual organization/edit/delete, keyword retrieval/source inspection, responsive UI, automated Alpha QA, five screenshots of the running application, task-board/agent-log handoff, and the two-page Alpha report with factual AI development reflection.

In Progress: optional OpenAI adapter (19 SDK-mocked tests passed, live provider unverified). The Alpha report, AI development log and validation record are complete; the report PDF has been checked as two pages with no clipping. Supabase, semantic retrieval, complete held-out evaluation, and final deployment/delivery remain To Do.

Verified development checks: 60 unit tests, 6 Playwright tests, typecheck, and production build passed. These are software checks; they are not the specification's 60-source/60-query quality evaluation. No live model-quality result, cloud-account integration, deployment, or human review is claimed.

## Ownership

Assignees are proposed responsibilities for Yiyun Yu and Yuxuan Xia. They do not imply completed human implementation or review. Codex assists implementation, and Human review stays Pending until actually performed. The workspace is private; no collaborator has been notified or shared into it.

## Updating and submission evidence

Move a task to Done only after its acceptance criteria have been checked and Evidence records the actual commands, screenshots, or other results. Refresh `backlog.json` and `backlog.csv` after status changes.

For submission, include the real Notion database link and a clearly labeled export/snapshot if the native board cannot be captured. A private link does not guarantee grader access. Do not describe a rendered export as a native Notion screenshot.
