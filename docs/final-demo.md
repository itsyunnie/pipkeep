# Pipkeep Final demo

Preparation draft, 4 December 2026; status updated 6 December: [pipkeep.vercel.app](https://pipkeep.vercel.app) was checked at `main` commit `3059e9e` and passed 58 automated core-flow checks plus 33 separate checks across a production redeploy. Sources and the quota counter persisted. See the [deployment record](deployment.md) for current provider configuration and remaining live checks; teammate browser acceptance, real-source evaluation and participant results are separate tasks.

The [Final Demo instructions](https://docs.google.com/document/d/1dhGu2UkCRFt30d9hiOTeas_14vpuhrvMYaAuowVwK6g/edit) ask for a **5–8 minute** presentation covering context and requirements, a working demo, AI development tools/environment, and reflection on goals, metrics, lessons and roadmap. Demo Day is **Thursday, 10 December, 7–10 PM, CoDa B60**; the room opens at 6:30 PM. Stay until the team has been graded.

The newer [Final Report instructions](https://docs.google.com/document/d/14OW9uXH4dsV4oRHWtn21oCHi8RnKL0z9oKR1WOf4JOg/edit) require a **4+ page business/requirements report plus around 1–2 pages of reflection**, submitted together as **one document on Gradescope by 10 December, 11:59 PM**. Include the code and deployed-app links; slides do not replace this document.

## Final report checklist

- [ ] The 4+ page section explains the target users, context and requirements, with screenshots or a short video of the key features. Use deployed evidence and identify its version.
- [ ] Describe the final architecture and changes from the proposal in a few sentences. Explain agent-readiness setup, with concrete examples such as AGENTS.md, tests, CI or repository structure; include a diagram if helpful.
- [ ] The 1–2 page reflection names the primary agent tools and models, useful guardrails and overhead, the tasks where agents helped most and where manual intervention was needed.
- [ ] Discuss successes/challenges and recurring failures, including whether they came from model/tool limitations or repository structure and verification loops. State unfinished features, remaining mocks, other difficulties, and whether the work's difficulty, time and reward felt appropriate.
- [ ] Report measured counts and limits separately from targets. The original 60-source/60-query commitment remains unmet until measured at that scale; the smaller planned real-source check and five-user sessions are not completed results.
- [ ] Combine both sections into one document, check link access, and upload it to Gradescope before the deadline.

## Seven-minute run-of-show

These speaking roles are proposed; rehearse and adjust together.

| Time | Speaker | What to show or say |
|---|---|---|
| 0:00–0:45 | Yiyun | The problem: a friend recommends a place, but the name disappears into a chat or screenshot. Pipkeep saves the original and helps retrieve the recommendation later. Name the intended user and the capture → organize → retrieve requirements. |
| 0:45–1:15 | Yiyun | Explain the product boundary: results come from this user's saved recommendations. Unknown fields stay blank; a partial match shows what the source does not support. |
| 1:15–3:45 | Yiyun | Run the working flow below, with Yuxuan ready to explain a model result or switch to the backup recording. |
| 3:45–4:35 | Yuxuan | Give an architecture overview: Next.js UI/API, Supabase Auth/Postgres/private Storage, Claude extraction and Voyage search. Identify which deployed components are actually enabled. Explain the change from the original OpenAI plan. |
| 4:35–5:40 | Yuxuan | Show one compact results table: extraction, keyword versus hybrid retrieval, no-answer mistakes and user tasks. Keep development results separate from held-out results. Include counts, not only percentages. |
| 5:40–6:40 | Both | Explain how Codex and Claude Code helped with implementation/testing, what needed correction, and what the humans reviewed. Use one concrete example: category labels were too permissive, or similarity was incorrectly treated as support for an unstated detail. Describe the fix and remaining limit. |
| 6:40–7:00 | Yiyun | State which original goals were met, one remaining limitation and the next improvement. Leave the app/repository links visible. |

## Working flow

1. Open a prepared demo account and save a note or screenshot. Show that the original is saved before extraction finishes.
2. Inspect the extracted fields, leave an unknown field blank, and correct a detail if needed. Reopen the retained original alongside the editable fields.
3. Search with a paraphrase, then try a query with an unsupported detail. Explain the returned source and its partial-match warning. Show the actual search mode if the provider falls back to keywords.
4. Run one rehearsed query for something absent from the library. If the app returns a partial result, explain that limitation rather than calling it a successful no-answer result.
5. Briefly switch to a second signed-in account to show its separate library, or show the verified clip of that check. Delete the disposable demo record if time allows.

Use de-identified, consented examples or visibly labelled fictional demo content. Do not use private chats on the projector. The prepared examples demonstrate behavior; they are not a new evaluation set.

## Evidence and claims

- [Final screenshots](evidence/final/README.md) show the deployed app on 6 December with fictional sources: note/screenshot extraction, the reopened original and keyword study search. The older images directly in `docs/evidence/` remain local Alpha evidence.
- [PR #35](https://github.com/itsyunnie/pipkeep/pull/35) contains extraction comparisons on 40 synthetic development sources. All three models were rerun with corrected category labels on December 4 ([results](../evals/extraction/results/2026-12-04-dev.md)). These are development results, not held-out acceptance evidence.
- [PR #37](https://github.com/itsyunnie/pipkeep/pull/37) contains keyword/hybrid development comparisons. The December 4 offline replay has full-response counts **22/33, 13/24 and 13/21**. Those are development results, not the promised held-out evaluation.
- Use the [acceptance protocol](../evals/acceptance/README.md) and [user study](user-study.md) for final measurements. A missing result stays “not measured”; do not fill a slide with a target as if it were a result.
- Record actual human reviews separately from AI checks. Keep AI tool contributions and limitations in the report and presentation.

## Rehearsal and backup recording

- [ ] Finish the remaining [deployment checks](deployment.md), including each teammate's browser flow and live providers; retain the automated isolation and redeploy evidence.
- [ ] Record the deployed URL, exact Git commit, date, provider/model settings and data fixture used. Check that the deployment running during the demo matches this version.
- [ ] Confirm the model accounts allow the planned requests. Rehearse provider fallback and avoid changing models or thresholds after the final evaluation.
- [ ] Sign in before presenting, preload only the intended demo data, and check the projector resolution and mobile screenshot.
- [ ] Rehearse the whole talk with a stopwatch; aim for seven minutes. Both speakers should know the handoff points.
- [ ] Record a short backup of the **same production version** doing the same flow. Show the app, not dashboards containing keys or other users' data. Note the URL, commit and recording date beside the clip.
- [ ] Play the saved clip once without relying on the network. If using it on stage, say it is a recording from that version. If the app changes, recheck or rerecord it.
- [ ] Open the final report, repository, app and slides links from a separate browser session to verify access. Confirm the course submission fields and deadline before uploading.

Track the final report/demo in [#7](https://github.com/itsyunnie/pipkeep/issues/7) and each teammate's deployed run in [#30](https://github.com/itsyunnie/pipkeep/issues/30).
