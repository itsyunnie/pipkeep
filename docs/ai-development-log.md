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

## 3 November 2026 — review against the course requirements (Claude Code)

Yuxuan used Claude Code to check the Alpha against the course documents and the graded Tech Spec, re-run the test suite from a fresh clone (typecheck, 60 unit tests, 6 browser tests, build: all pass), and try the running app with partial-memory queries. That surfaced one real bug: keyword search only matched exact whole words, so `croissant` never found `croissants` (fixed in PR #15 with two new tests). The Notion board was reorganized from 15 to 20 tasks, the open ones got GitHub issues, and CI was added (PR #14). Repository copies of the Notion board and other process files were removed as redundant; the board and the issues are the record.

## 4 November 2026 — Alpha fixes before submission (Codex)

We asked Codex to fix and verify the three PRs, merge passing changes, and sync the existing report and board without starting Final features. CI now runs coverage. Search uses explicit noun pairs to avoid merging names such as Han/Hans, prefers exact words at equal coverage, and breaks final ties by ID. The dev scorer now checks expected outcomes and missing-information warnings, including partial false matches. Category variants share one filter, and ignored-word queries ask for a more specific query.

The combined changes passed typecheck, 105 unit tests, 8 browser scenarios and the production build. Unit coverage in `lib/` is 96.96% lines and 91.56% branches. On the 33-query development set, keyword search finds an acceptable record in the top three for 27/29 answerable queries, but only 16/33 full responses match all labels. Three of four strict no-answer queries still return partial matches. This gives us a clearer baseline for later retrieval work; it is not the held-out evaluation. No live model calls were made.

## 21 November 2026 — records get an owner (Claude Code)

Yuxuan asked Claude Code what could be done while the provider decision (issue #24) and the Supabase project were still pending. It picked the half of issue #26 that needs no account: every record now stores an owner, the store only reads and writes the current owner's rows, and every API route receives the owner from one place (`lib/auth.ts`). Sign-in (issue #25) will plug in there. Until then the owner is always the single local user, so the app behaves as before.

Tests were written first and failed for the expected reason (both users saw both records). Two deliberate breakages of the owner filter were then tried, and the new tests caught both. A library saved before this change is upgraded once on first open; this was checked on a copy of a real local library with seven records and one screenshot. Result: typecheck, 115 unit tests, 9 browser scenarios and the production build pass.

Not done here: there is still no sign-in and no 401 for signed-out requests, so this is not yet production authorization.

## 26 November 2026 — records can live in Supabase Postgres (Claude Code)

Yuxuan created the Supabase project and asked Claude Code to move records to it (issue #27). Claude Code first moved the existing store tests into one shared set that any store has to pass, ran it on the SQLite store, then wrote `lib/supabase-store.ts` and a migration with row-level security. The API routes now wait for the store, so either store fits behind them. The app itself still uses SQLite: the Supabase store needs a signed-in user, which arrives with sign-in (#25), and it refuses screenshots until private file storage exists (#28).

Postgres over Supabase's API has no multi-step transactions, so every write names the revision it read and the database applies it only if the row still has that revision. A test with two simultaneous edits and two simultaneous extraction starts checks that exactly one wins.

The migration was tried on a throwaway local Postgres (PGlite, with stand-ins for Supabase's users and roles) before it touched the real project, then run in the project's SQL Editor by Claude Code at Yuxuan's request. `pnpm test:supabase` creates two throwaway users, runs the 21 shared tests as those users, and asks the database directly as the other user and as a signed-out visitor: 27 tests pass on the real project, and the users are deleted afterwards. The first real run failed two checks because Claude Code's own test left one user a row of their own; the test was fixed, not the store. Two deliberate breakages (ignoring the revision, listing oldest first) were each caught.

Not done or not covered: GitHub Actions has no keys, so these tests run only on a machine that has them; they run against the team's only project; a library of more than 1,000 records is read in pages but that path is untested; the extraction lease still uses the app server's clock.


## 4 December 2026 — email/password sign-in (Codex)

Yiyun asked Codex to finish the work that could be done before deployment and send the login/storage changes to Yuxuan for review. Sign-up, sign-in and sign-out now use Supabase Auth with HttpOnly cookies. The server verifies the user before each library API request and creates a Postgres client carrying that user's session. Local SQLite mode stays available; Vercel refuses local mode and missing cloud configuration.

Independent review also caught a proxy branch that treated a temporary Auth outage as a missing session; network errors, 429 and 5xx now return 503 consistently. The first browser run found that Next's proxy uses an internal request URL. The origin check rejected valid form submissions until it used the original Host header. Later failures were test assumptions about quoted note text and a PKCE cookie; those assertions were corrected.

Typecheck, 140 unit tests, 9 existing local browser scenarios, 4 new auth browser scenarios and the production build pass. The new browser tests use the real Supabase SDK against a loopback HTTP fixture: they cover desktop/390px login, logout, confirmation, token refresh, forged-cookie rejection and two-user API access. They are not live Supabase or RLS results. The 25 hosted-store tests remain skipped without project credentials; unit line coverage is 83.94% and excludes the browser tests. No hosted configuration or database migration was changed.

## 4 December 2026 — private screenshots (Codex)

Codex added direct signed uploads, server validation and authenticated source streaming for #28. A screenshot goes directly to Storage so a 10 MB original does not pass through Vercel's 4.5 MB request limit. Source download URLs remain server-side. Deletion first hides the record, cancels its extraction lease and then removes the file; a failed cleanup remains retryable.

Review caught that Storage can return a successful empty deletion when a policy refuses it, so cleanup now checks that the file is absent. It also caught an expired upload ticket retrying the same URL; the next save now requests a new ticket. The first large-file browser assertion used Playwright's unavailable File request body; it now checks the fixture's received byte count and the original's SHA-256.

The combined Auth/Storage branch passes typecheck, 155 unit tests and production build. Nine existing local browser scenarios pass. Five cloud browser scenarios use the local HTTP fixture, including a valid 6 MB PNG; 18 local PostgreSQL checks exercise policies and source constraints under a non-superuser role. Hosted Auth/Storage, the new migration and redeploy checks remain pending. The 26 hosted tests are skipped without credentials. These results are separate from teammate review and live deployment.

## 4 December 2026 — daily extraction allowance (Codex)

Before enabling public model access, Codex added a per-account daily allowance stored in Postgres. The extraction route reserves a slot using the verified user's session before calling the model; exhausted accounts keep their saved source and can enter details manually. The capture and extraction controls now explain when content is sent to the AI provider. Review also caught that source download, quota and model timeouts can exceed the old 60-second route duration; it is now 120 seconds for Vercel Fluid Compute.

Typecheck, 180 unit tests and the production build pass; 27 hosted checks are skipped. The new allowance helper has full line/branch coverage, and 22 local PostgreSQL checks cover counter persistence, the cap and access rules. An opt-in hosted test is ready to check concurrent HTTP clients after project access is available. No hosted migration or real model call was made.

The first route test sent extra fields that the existing strict schema correctly rejected; the normal request and the rejection case are now tested separately. Initial browser runs hit development compilation timeouts while the host was busy. All nine local scenarios passed across the run and one unchanged-timeout retry; all five Auth/Storage scenarios passed both a production-build control and the standard development fixture rerun. Hosted behavior and human review remain pending.
