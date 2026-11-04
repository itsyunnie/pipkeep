# AI-assisted development evidence - 2 November 2026

This is a factual record of the current Codex session. It is not a retrospective claim that either teammate independently implemented or reviewed the code. Human acceptance and teammate review are still pending.

## Context and task translation

User instruction (verbatim): "什么都没有，现在就是要由你来开始先建立这个本地运行的 demo，然后把所有的事情都完成。也就是说整个流程都会通过你来完成，所以我需要你有非常明确的步骤，和符合作业要求的内容，然后把这个事情做完。"

Inputs supplied to implementation: the approved full Technical Specification, Alpha guidance, scoped design/plan, AGENTS.md, shared TypeScript types and explicit endpoint contracts. The Alpha guidance requires a working demo with screenshots/video, an actual task-management backlog, and reflection on AI coding-tool use.

Scope decision: no external credentials or code existed. Build a genuine local workflow with SQLite, immutable files, manual organization and keyword search, while isolating optional model integration and tracking cloud capabilities as unfinished. This kept the demo independently usable without fabricated AI outputs.

## Real worker instructions (excerpts from this session)

Frontend task: "只负责 app/layout.tsx app/page.tsx app/globals.css components/**；不要改package/lib/API/docs。API由主agent实现，合同写在design。"

Provider task: "主用户无APIkey，不可虚构livevalidation。模型坚持spec gpt-5.4-mini-2026-03-17 ... 无key抛明确错误 ... 不返回假结果。"

Independent review task: "重点找会阻止演示/数据安全的具体bug：真实持久化、保存原始来源、revision并发、delete/late writes、图片验证、localorigin、schema/接口一致、错误source留存。不提出超出Alphascope的生产平台需求。"

The work was divided by file ownership: frontend, extraction adapter, task-management board, and backend/review. A shared contract limited conflicting assumptions. Codex implemented the product and generated tests; test authorship is therefore AI-assisted throughout, not an AI-versus-human experiment.

## Observed failures and revisions

1. The initial image validator checked file signatures only. Independent review reproduced a four-byte JPEG being accepted. Validation now fully decodes through Sharp, checks actual type and caps pixel count before saving; 10 dedicated regression tests cover real PNG/JPEG and invalid inputs.
2. Category-filtered search initially removed unclassified captures before checking completeness. That could report a confident no-answer despite unseen sources. The completeness check now includes unclassified pending records, with a regression test.
3. Frontend and extraction short-field limits initially differed from the API's 200-character limit. Review aligned short fields to 200, reason to 2,000, and note to 12,000 characters.
4. A sample 1-pixel PNG fixture turned out to be undecodable. Browser uploads now use decoder-generated real fixtures; the store fixture was replaced with valid PNG bytes.
5. The first screenshot attempt ran before seeding completed and timed out. The source-detail screenshot initially captured before the image finished loading. Evidence capture now waits for existing records and image.decode(), then captures real viewport/dialog images.
6. Local sandbox restrictions prevented the tsx CLI's IPC socket. The seed command was changed to `node --import tsx`, which completed without that socket. Local HTTP/browser processes were run with the required tool permissions.
7. The first extraction test failure was a case-sensitive prompt-string assertion, not an API defect. The assertion was corrected to check the intended constraint; this illustrates why a failing AI-generated test also needs interpretation.

## What helped, and what is not yet measured

Parallel code generation produced UI and provider work against a shared contract while backend work proceeded. Independent review found defects that the first 49 passing tests missed; after corrections, 60 unit tests passed. Six browser/HTTP scenarios exercised the real local app, including upload and mobile keyboard behavior. This is evidence of useful review and regression testing, not a measured claim about hours saved or superior AI test quality.

Formal AI-authored versus human-authored test comparison, actual teammate PR review, model quality/cost/latency comparison, user study and held-out retrieval evaluation remain future work. The provider tests mock the SDK; no API key was available and no live inference occurred.

## GitHub and teammate handoff — 3 November 2026

User instruction: "你可以新建一个repository作为这个project的repo". The teammate's request was to share code through GitHub, receive collaborator access and independently run/test it using README instructions. The user supplied the GitHub username separately.

Codex audited the handoff and delegated an independent read-only review. The review identified that README depended on the original machine's launcher and the browser-test server used a Unix shell script and `/tmp`. The handoff now documents standard pnpm setup, pins the tested toolchain and uses a Node server command plus the OS temporary directory. A teammate checklist and PR template describe actual testing/review evidence; neither records a human contribution as completed.

A fresh source-only installation caught a real failure that the already-installed project concealed: pnpm rejected an unapproved esbuild install script. A narrow project-level esbuild permission fixed it. A second fresh copy passed frozen installation, seeding, typecheck, 60 unit tests, 6 browser scenarios and the production build. This check reused the same macOS host and package cache; it does not establish Windows compatibility or replace the teammate's independent testing. No model calls were made.

Created the private [GitHub repository](https://github.com/itsyunnie/pipkeep), uploaded the original Alpha commit plus the handoff changes to `main`, and verified the remote files and default branch. Sent a write-access invitation to the user-supplied teammate account `yuxuanx-rain`; the invitation was still pending acceptance when checked. No human PR review was created or marked complete.

## Backlog cleanup and first pull requests — 3 November 2026

Tool: Claude Code (Opus), driven by Yuxuan Xia. Codex had produced the Alpha; this session checked it against the course requirements before the Nov 5 submission.

User instruction (verbatim excerpt): "然后notion的任务表你看看拆分的是否合理吧，而且要像人真实写的，别全是ai痕迹，clean version" and later "也要保证我们做的这个产品本身它是符合要求的……是否有什么可以 improve 的地方。"

What was done, in order:

1. Read the Final Project description, the Alpha/Tech Spec/Proposal guidance docs, the graded Proposal and Tech Spec, and the Alpha draft. Re-ran the clone from scratch: `pnpm install --frozen-lockfile`, typecheck, 60 unit tests and 6 browser tests pass.
2. Reorganized the Notion board from 15 to 20 tasks: the Final work was one task per area (cloud, retrieval, evaluation, delivery) and is now split into login, cloud storage, semantic search, evaluation, real-example extraction test, CI, deployment, user testing, report/demo. Task text was rewritten in plain language; owners follow the Technical Spec split.
3. Walked through the running Alpha and probed search with partial-memory queries. Found that `croissant` does not match `croissants` and `noodle` only partially matches `noodles` (exact whole-word matching). Typos and synonyms also miss; those are left for semantic search (PIP-13).
4. Opened GitHub issues #1–#13 for the open PIP tasks and the search bug, then three pull requests: CI workflow (PIP-18), singular/plural matching in keyword search (PIP-05, +2 tests, 62 passing), and this documentation sync (PIP-11).

What the tool got wrong or needed correcting: the first Team-roles wording for the Alpha report was too detailed (who ran what on whose machine) and was cut back to the task-board split at the user's request. Editing Notion as a workspace guest meant blocks could not be deleted, only emptied; one stray keystroke landed in a task's Assignee field and was fixed by hand.

Human review of these pull requests is still pending until the teammate has actually reviewed them.
