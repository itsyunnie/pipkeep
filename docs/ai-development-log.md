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

## 22 November 2026 — extraction scoring tool (Claude Code)

Yuxuan asked where the course requires real people or real data. Claude Code checked the Final requirements and the Technical Specification: the course only asks for automated tests, while the real sources and the five-user study are our own spec's targets. We agreed to finish the synthetic side first and keep real examples for the held-out set, so they are not seen while tuning.

Claude Code then wrote `evals/extraction/run.ts` and a 30-note development set with labels. The tests were written before the tool. Six deliberate breakages of the scoring (for example, letting an empty output pass, or not counting a missed recommendation) were each caught by at least one test. No model key was available, so **no extraction result was measured**; the tool refuses to run without a key instead of printing made-up numbers.

Labelling by the note's text showed that some fields in the search development set are not in the notes (for example a city for the cinema). The extraction labels mark those as unsupported; the search set was left unchanged so its Alpha baseline still holds.

## 22 November 2026 — extraction moved from OpenAI to Claude (Claude Code)

Walking through the app showed that a saved screenshot stays empty and unsearchable until someone types its details, because extraction had never run on a real model: neither of us had an OpenAI key. Yuxuan has Claude API credit, so Claude Code replaced the OpenAI call in `lib/extraction.ts` with the Anthropic SDK (issue #24). The prompt, the output schema and the review rules are unchanged; only the provider call, the error mapping and the key names differ.

SDK usage was checked against the installed package's types instead of memory. That caught one difference from the OpenAI version: when a reply does not fit the schema, this SDK raises its base error class, so that case is mapped to "unusable response" explicitly. Thinking cannot be switched off on `claude-opus-5-5`, so the spec's "reasoning: none" became low effort.

The stored label for extracted records changed from `openai` to `ai`. The automated provider tests mock the SDK: typecheck, 112 unit tests, 9 browser scenarios and the build passed. PR #33 also records three real calls on synthetic screenshots, including English, Chinese and a mixed recommendation/warning source. Real-phone screenshots and held-out quality testing remain pending.

## 22 November 2026 — first real extraction, then automatic reading (Claude Code)

With Yuxuan's key in `.env.local`, Claude Code made the project's first real model calls. Three generated chat screenshots (English, Chinese with small talk, one recommendation plus one warning) were read correctly in about three seconds each, and upload → extract → search worked through the running app. The same request cost about 1.2 cents on Opus 5.5, 0.6 on Sonnet 5.5 and 0.03 on Haiku 5.5. This is a smoke test on three clean images, not a measured accuracy; one screenshot got a different category on a second run.

The walk-through also showed that extraction only ran when someone opened the record and pressed a button, which does not match the proposal's "without manual organizing". A capture is now read once, automatically, right after it is saved. The browser test for this stubs the two AI answers, because the test suite runs without a key; the real path was checked by hand with a typed note, which came back filled in without pressing anything.

## 22 November 2026 — screenshots in the evaluation and a first model comparison (Claude Code)

Yuxuan pointed out that the scoring tool only covered typed notes, while screenshots are the main way into the product. Claude Code added 10 mock chat screenshots to the development set, each drawn from a chat stored next to it, and the tool now reports notes and screenshots separately and adds up token use.

With Yuxuan's agreement to spend about half a dollar, the same 40 sources were run once on three models. Opus 5.5: 97.3% of supported fields correct, 2.4% unsupported, $0.35. Sonnet 5.5: 94.6% and 6.8%, $0.18. Haiku 5.5: 95.9% and 4.8%, $0.01. The score reports are in `evals/extraction/results/`; structured responses were not retained.

What the numbers changed in our thinking: the cheapest model is close to the most expensive one on this set, and the commonest error for all three is a dish written into the category field, because the prompt never says what a category is. That is a prompt problem to fix and re-measure, not a reason to pay for a bigger model. The limits are written next to the results: one run each, synthetic sources, AI-assisted labels, and not the held-out set.

## 22 November 2026 — one prompt change, measured before and after (Claude Code)

The first run showed the same mistake on all three models: a dish in the category field. The extraction prompt said only "location, category, and reason must be explicitly supported" and never defined a category.

Prompt sentence added: "category is the general kind of place in a word or two (for example restaurant, café, bakery, bar, bookshop, park, cinema); fill it only when the source names the kind of place or the place's own name contains it. A dish, drink or cuisine is not a category and belongs in reason."

Re-running the same 40 sources with nothing else changed: supported fields correct went from 97.3% to 100.0% on Opus 5.5, 94.6% to 96.6% on Sonnet 5.5 and 95.9% to 99.3% on Haiku 5.5; unsupported fields fell from 2.4% to 0.6%, 6.8% to 3.0% and 4.8% to 1.7%.

Two things worth remembering. First, the fix had side effects: Haiku started calling trails a "park" because that word is among the examples, and Opus wrote "kitchen" for a restaurant whose name ends in Kitchen. Examples in a prompt get copied. Second, we resisted loosening two labels that looked too strict, so that the only difference between the rounds is the prompt. Both rounds cost about $1.10 in total, and the cheapest model ended within one field of the most expensive.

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

## 4 December 2026 — extraction review fixes (Codex)

Review found that an accepted 10 MB upload could exceed Claude's 10 MB base64 limit, and a long screenshot could exceed its 8,000 px edge limit. The adapter now prepares a bounded inference copy and leaves the original untouched. It also checks refusals before parsing JSON, since the SDK's parse helper tries to parse plain-text refusals. Regression tests cover both image limits and a refusal through the real SDK with a mocked HTTP response. Typecheck, 122 unit tests and the production build pass. No live model calls were made for these fixes.

## 4 December 2026 — delayed configuration (Codex)

A browser regression showed that a new capture was not read if the AI configuration arrived after its dialog opened. The dialog now waits for configuration and skips automatic extraction once the user starts editing. Loading the configuration separately also keeps an older library response from hiding a newly saved capture. Browser checks cover delayed configuration, unsaved and saved manual details, and reopening without another extraction.

## 4 December 2026 — extraction label review (Codex)

The category labels did not match the revised prompt: every category was optional, and some accepted a dish, cuisine or guessed place type. Codex corrected the labels and added checks for omitted explicit categories and inferred types. Completed evaluation runs now keep structured responses, the prompt and labels locally for rescoring. The November results remain marked as historical; no new model calls were made for this review.

## 4 December: search review fixes

Codex reviewed the database and semantic-search PRs. Replaying the saved scores showed that similarity removed the warning for unsupported opening hours and campus proximity. We kept the fusion order and made unverified words partial, and corrected the UI to show the mode used for each search. The offline replay is recorded in `evals/search/results/2026-12-04-*-conservative.txt`; it uses the existing scores, not new API calls. Retrieval counts stayed the same, while full-response scores fell because true paraphrases also remain partial.

Checks: typecheck, 168 unit tests, 10 browser tests and production build passed. The 30 real-Supabase tests were skipped because this review had no project credentials.

## 4 December: search data notice

Codex added a short notice beside search explaining that Voyage receives searchable notes, saved details and queries when search by meaning is enabled. It remains visible after keyword fallback, since text may already have been sent. The notice is connected to the input for screen readers. Typecheck and the existing response-mode browser scenario passed, including the notice at 390px without horizontal overflow. No model calls or ranking changes were made.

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

## 4 December 2026 — deployment preparation (Codex)

Yiyun asked us to continue Vercel setup while waiting for the Supabase invitation. Codex pinned the Node engine to 24.x, corrected the public-repository setup text and added a deployment checklist. The open-ended engine range could otherwise select a newer Node major on Vercel. Cloud PR integration, teammate review and hosted checks are still pending.

Frozen installation, typecheck and the production build passed with Node 24.22.1 and pnpm 11.25.0; the lockfile is unchanged. The initial offline install could not find a cached package, so the normal frozen install was used. This change does not deploy the app or verify the shared Supabase project.

## 4 December 2026: Final demo preparation

Yiyun asked Codex to finish the available Final preparation and list the work that still needs either teammate. Codex checked the latest course instructions, current PRs and evaluation artifacts, then prepared a seven-minute demo runbook, a five-user study protocol and blank acceptance recording sheets. The protocols keep development results separate from held-out results and include full-value review of extracted reasons. No participant sessions, hosted checks or new model calls were performed for these materials.

## 6 December 2026 — Final evaluation scope (Codex)

Yiyun asked Codex to act on the plan to collect real examples during the five-user study and reduce the Final evaluation size. Codex added a dated plan for ten new real sources and twenty queries, a blank source manifest and the agreed 7–8 December recruitment window. The original specification targets remain visible, and the smaller study does not count as meeting them. No participants, sources, labels or results were invented; recruitment, consent, human labelling and the actual runs remain to do.

## 6 December 2026 — held-out library review (Codex)

Codex reviewed PR #50 and found that queries for skipped extraction sources were rejected by the scorer, which made it impossible to keep their misses in the denominator. The library now retains every skipped or missing source ID, rejects collisions with distractors and supports an all-skipped run. Retrieval on accepted records is reported separately from full-response acceptance; an incomplete library cannot earn successful no-answer credit. The primary planned library uses only held-out real sources, with synthetic distractors available as a separate optional check.

The branch passes 283 unit tests and typecheck; 32 hosted tests are skipped. Seven new regression cases use saved development output and offline search, including the actual CLI artifact and refusing a query file that would replace the frozen records. No new held-out data, participant results or provider calls were introduced.

## 6 December 2026 — extraction recovery (Codex)

Yiyun asked Codex to fix a review finding: after extraction failed, the dialog could adopt a newer revision while keeping old fields and overwrite another tab's edits. Conflicts and failed refreshes now require an explicit reload. Ordinary provider failures still allow manual organization when the saved fields have not changed.

Typecheck and eight focused browser scenarios pass, including two-tab edits, failed reloads, manual recovery and delayed configuration. CRUD uses the real local store; model responses are stubbed. The first run exposed a broad alert locator and development compilation delays. The locator was scoped to the dialog, and the same timeout settings passed after warming the local routes.

## 6 December 2026 — production checks (Codex)

Yiyun asked Codex to continue deployment and check the available cloud flows. Vercel now deploys `main` automatically. A production smoke script passed 58 checks with two disposable synthetic accounts, including a 6.49 MB image, and a separate hosted quota test passed. The temporary accounts and uploaded file were removed and checked. Codex updated the deployment notes; production sign-up, live model calls and both teammates’ browser acceptance in #30 remain open.

A later actual production redeploy at `3059e9e` passed 33 separate checks: the note ID/revision/fields, screenshot ID and original bytes, and user-scoped quota date/count stayed unchanged. Deletion, sign-out and cleanup passed afterwards. This used the quota RPC and no provider calls; the deployed extraction allowance/429 flow remains to be checked.

## 6 December 2026 — study account recovery review (Codex)

Codex reviewed PR #49 and fixed the study account tool before its next use. It now records creation intent and project/run provenance, writes the returned account ID before seeding, and keeps a private atomic journal through failures. Removal checks the exact account email and server-side marker, handles paginated screenshots, and verifies files, users and records are gone. An uncertain creation outcome or an older journal without provenance stops for inspection.

The branch passes 294 unit tests and typecheck; 32 hosted tests are skipped. Fourteen new offline lifecycle tests cover interruption, wrong-project and non-study-account refusal, partial cleanup and silent no-op responses. No hosted accounts, credentials or model calls were used for this review.

## 6 December 2026 — first-use and text-size review (Codex)

Codex checked PR #51 at 320, 390 and 1440 pixels, including empty and populated libraries, no search results, capture errors, candidates, extraction errors and deletion. The local cloud fixture also covered login and signed-in headers. These browser viewport checks passed; no physical phone or Safari check was made. One existing test sometimes closed before its delete request finished, so it now waits for the dialog to close. The final local browser run passed all 19 tests; the five Auth/Storage fixture tests also passed.

## 6 December 2026 — clearer home page and To organize tab (Claude Code)

A first-time walkthrough at 375 pixels (new account, one pasted note, local server against the hosted backend) showed three problems. The empty library had no search box, so "Find it later" pointed at nothing. The To organize tab repeated the library's add button, search and filters under a different heading. Two blocks of small print sat between the search box and the first card.

Claude Code changed the page so the search box is always in the library, the To organize tab shows only its own explanation and list, and the search explanation and the Voyage AI notice are one visible paragraph. A record filled in by AI now says so beside the saved date. The breadcrumb is hidden at phone width because the tabs already show the place.

A second pass confirmed that #51 and this change touch only the stylesheet, the page, capture and record components, browser tests and this log: nothing under `lib/`, `app/api/` or `supabase/`. Walking every screen again at 375 and 1280 pixels found four more problems, all on the phone. Search results appeared below the fold, so a search looked like nothing happened; the page now brings the search box to the top once the answer arrives. Save and Cancel in the add dialog were off-screen; they now stay at the bottom. The "needs organizing" notice squeezed its sentence beside its link. A search on an empty library showed the three steps under a "Results for" line; it now answers like any other search, as it did before #51. The add dialog is titled "Add recommendation" like the button that opens it, and says plainly that the note is sent to the AI provider when extraction is on.

Typecheck, 305 unit tests, 21 local browser tests and the five Auth/Storage fixture tests pass. The new phone test fails with either fix turned off. Checked in a browser at 375 and 1280 pixels; no physical phone or Safari check was made. The throwaway account was removed afterwards.

A third pass took the two items first left open. Once AI has filled a record, the prominent "Extract from original" button looked like a step still to do; in that state it is now a quiet "Read the original again" link that says it replaces the details. The button is unchanged before any reading and after manual edits. A message with several suggestions used to keep one and drop the rest without saying so. The dialog now says how many suggestions it found, marks the chosen one, and after saving lists the other positive ones under "Also in this message", each with "Save this one too". That uses the existing save request with the same original note and that suggestion's details, so no route, store or schema changes; a retry reuses the capture id and cannot save twice. A screenshot cannot be sent again from the browser, so for screenshots the dialog says to add it again. Warnings are not offered.

Typecheck, 305 unit tests, 22 local browser tests and the five Auth/Storage fixture tests pass. Tried with the live model in local mode on a note naming two places, at 375 and 1280 pixels. Not tried against the hosted backend; the cloud store saves a note with details through the same shared path, which the store contract tests cover.

## 6 December 2026 — Final handoff update (Codex)

Codex updated the agent handoff and report checklist to the current cloud stack and the newer 4+ page brief plus 1–2 page reflection requirement. The deployment notes now record the live synthetic extraction checks, matched keyword/hybrid environments at `1b551e3`, and the separate 20-attempt endpoint-limit check. Four inspected screenshots show fictional app data; no participant results were added. The study instructions now link both public conditions and require freezing their common commit before sessions. Documentation links and diffs were checked; these edits do not change application behavior.

## 8 December 2026 — retained suggestions and interrupted saves (Codex)

Review found that closing the dialog lost the other suggestions after the first was saved, and an additional save did not prevent closing or deletion while its request was pending. Both stores now keep unselected positive candidates in the existing JSON. An owner-scoped endpoint saves a retained note suggestion with a stable capture ID, so retrying after reopening does not duplicate it or overwrite later edits. Screenshots still require adding the original image again. The dialog uses the same busy guard for this action.

Typecheck, 46 focused store/cloud-boundary tests and one browser regression pass. The browser check uses real local persistence with a stubbed model: it closes, reopens and reloads, then delays a committed save, blocks dismissal, loses the response and retries without making a second copy. The shared store contract also covers ownership and stale requests. No hosted credentials, provider calls or participant sessions were used for this fix.

The integrated check passed typecheck, 310 unit tests (35 hosted checks skipped), 22 browser tests, five Auth/Storage fixture tests, 36 tests against the real Supabase project and the production build. Its first full browser run exposed different temporary database paths in the runner and worker; the config now shares one isolated path, and the rerun passed. New suggestion text keeps the existing minimum sizes. README and deployment notes also record Yiyun’s separate December 8 browser run.
