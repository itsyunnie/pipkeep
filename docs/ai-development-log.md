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

## 28 November 2026 — search by meaning (Claude Code)

Yuxuan asked Claude Code to start issue #5 once the provider was settled (#24) and the Postgres store was up for review. It looked up Voyage AI's current models and limits in the official documentation first, then wrote the client, a vector cache in both stores and the evaluation tooling against a stand-in provider while Yuxuan created the key. Search falls back to keywords without a key or when the provider fails.

The rule that labels results was not written until real similarity scores were available. The first idea, two similarity thresholds, did not survive the data: a wrong record for "sushi in Palo Alto" scored 0.552 while a correct paraphrase scored 0.511, and mistaken-memory queries scored as high as true ones. The rule that came out uses similarity together with what the query names (a recommender, a place, a category), and one threshold.

To check that the rule was not just fitted to the 33 development queries, Claude Code wrote two more batches of queries without looking at their scores. The second batch (24 queries) exposed a real fault: the rule dropped records that shared a word about the subject, so retrieval was worse than keyword search (top-3 15/19 against 17/19). The rule was revised (a match on the place alone is not a result; one word of a longer place name does not name the place; close matches are listed first). The third batch (21 queries) was then run once and the rule was left as it was.

Full responses (right record first, right label, missing detail named), keyword against hybrid with `voyage-4`: 16/33 and 29/33 on the first batch, 8/24 and 22/24 on the second, 8/21 and 17/21 on the third. Results for something that was never saved fell from 8 of 14 such queries to 1. With the same rule and threshold, `voyage-4-lite` scored 27/33, 19/24 and 17/21, and `voyage-4-large` 25/33, 16/24 and 16/21; the threshold was set on `voyage-4`, so that comparison favours it. Through the running app, "pastry shop Ben likes" found the bakery whose note says "almond croissants", and "somewhere calm to get work done" found nothing although a quiet café is saved: the threshold also cuts off some true matches.

The vector table and its similarity function were tried on a local Postgres, then run on the Supabase project by Claude Code at Yuxuan's request; `pnpm test:supabase` passes 32 tests there, including that one user cannot read, search or attach vectors to another user's records. The measured similarity scores are saved in the repository, so unit tests replay all three batches without a key. Eight deliberate breakages (for example counting a place-only match, ignoring what the query names, rebuilding every vector on each search) were each caught by at least one test.

Not done or not covered: all three batches use the same 20 synthetic records, and Claude Code wrote and labelled the second and third batches, so none of this is the human-labelled held-out set the spec asks for. The threshold sits in a narrow gap (0.552 to 0.572 on these queries). Two unsupported-detail queries ("a bakery that only opens on Sunday", "coffee near campus") are now labelled close, which keyword search got right; telling those apart needs more than similarity. A Voyage account without a payment method allows 3 requests a minute.

## 4 December: search review fixes

Codex reviewed the database and semantic-search PRs. Replaying the saved scores showed that similarity removed the warning for unsupported opening hours and campus proximity. We kept the fusion order and made unverified words partial, and corrected the UI to show the mode used for each search. The offline replay is recorded in `evals/search/results/2026-12-04-*-conservative.txt`; it uses the existing scores, not new API calls. Retrieval counts stayed the same, while full-response scores fell because true paraphrases also remain partial.

Checks: typecheck, 168 unit tests, 10 browser tests and production build passed. The 30 real-Supabase tests were skipped because this review had no project credentials.

## 4 December: search data notice

Codex added a short notice beside search explaining that Voyage receives searchable notes, saved details and queries when search by meaning is enabled. It remains visible after keyword fallback, since text may already have been sent. The notice is connected to the input for screen readers. Typecheck and the existing response-mode browser scenario passed, including the notice at 390px without horizontal overflow. No model calls or ranking changes were made.
