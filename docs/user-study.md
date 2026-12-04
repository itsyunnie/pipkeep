# Pipkeep user study

Protocol prepared on 4 December 2026; **no participant sessions or results are recorded here**. This implements the commitments in our [Technical Specification](https://docs.google.com/document/d/1Lwa9Z8ehxtWB-eFZESdlqLtD6viDHfQjnkBUuMYIPRY/edit), not an instructor-wide numerical grading rule. Track results in [#12](https://github.com/itsyunnie/pipkeep/issues/12).

## Before the sessions

Recruit **five actual users**. Use anonymous participant IDs and keep contact details outside the shared results. Freeze the tested app commit, URL, model settings, tasks and scoring before the first session. Complete the two-account cloud smoke test first.

Prepare three capture tasks with the same mix for everyone: two notes and one JPG/PNG screenshot. Use consented, de-identified material or clearly identified study fixtures. Prepare two sets, A and B, of **four matched-difficulty retrieval tasks** each, with acceptable record IDs and an answer key fixed in advance. Match the sets on query type and amount of missing context. Keep the library and extracted text identical between modes; do not regenerate fields to favor one mode.

Set up a genuine keyword-only condition and a genuine hybrid condition. The current app's displayed search mode is not a mode selector. Before the study, verify the server configuration for each condition and record the mode actually returned; an unplanned keyword fallback is not a completed hybrid trial.

Read this short explanation before collecting consent:

> We are testing a student project, not you. You can stop at any time. We will record task times, mistakes and feedback without your name. With AI enabled, the source note or screenshot is sent to Claude for extraction, and searchable text and queries are sent to Voyage for embeddings. Records and original images are stored in Supabase. Please use only the supplied examples or material you have permission to share, without personal or sensitive details. May we record these task observations for our course report?

Record the answer. Ask separately before recording a screen or quoting someone. Declining consent means no session data is collected. Agree when study records will be removed and honor that choice; retain only de-identified, consented observations in the report.

## Tasks and timing

**Capture: three tasks per user, 15 total.** Start the timer when the participant opens **Add recommendation**. Stop when the UI acknowledges that the original was saved, before waiting for AI organization. Record seconds, save success, retries, assistance and later field corrections. Reopen the source to verify it was saved; record that verification separately from elapsed capture time. Keep the timer running through a retry and keep failed attempts in the results.

Our targets are **15/15 successful saves within 30 seconds** and **median capture time ≤20 seconds**, across all 15 tasks. Do not omit slow tasks or report AI completion time as capture time. If a save fails, the 15/15 target fails; report the failed task alongside the timing summary.

**Search: four tasks per mode per user, 40 total.** Start when the participant sees the task and may type. Stop when they choose a saved result and confirm its source, correctly conclude there is no result for a no-answer task, or give up. Record the returned IDs, selected ID, whether it matches the fixed answer key, elapsed seconds, query edits/corrections, assistance and actual response mode. Keep unsuccessful trials in the task counts and report their times separately; do not silently discard them from a speed comparison.

Use this planned assignment to balance order and query sets as closely as five users allow. These are session slots, not evidence that participants have been recruited.

| Slot | First block | Second block |
|---|---|---|
| 1 | Keyword / A | Hybrid / B |
| 2 | Hybrid / A | Keyword / B |
| 3 | Keyword / B | Hybrid / A |
| 4 | Hybrid / B | Keyword / A |
| 5 | Keyword / A | Hybrid / B |

Give the same short practice task before timing, outside sets A/B. Avoid hints about the answer during a timed task; record any help. There is no numerical user-search time threshold in our specification. Report correct tasks/20 for each mode, the timing distribution, corrections and the small study's order imbalance.

At the end, ask: “Would you use this again for recommendations?”, “What was confusing?”, and “What would you change first?” Record answers or a permitted paraphrase; do not invent or smooth over negative feedback.

## Recording and summary

Copy [user-study-template.csv](../evals/acceptance/user-study-template.csv) into an untracked results folder. Add one row per timed task and an `exit` row for each participant's reuse feedback. Fill planned task IDs before the session; observations remain blank until measured. Use ISO timestamps and seconds; write `not_completed` for an unfinished task rather than zero seconds.

Report:

- capture: completed saves/15, saves within 30 seconds/15, median of the recorded capture times, and all failures;
- search: correct tasks/20 per mode, times for successful and unsuccessful tasks, corrections, fallback/provider failures and assistance;
- feedback: reuse responses out of five, with short de-identified examples;
- conditions: commit, URL, date, devices, model settings, order assignment and consent/data handling.

The numbers must come from participants. Automated browser tests and teammate smoke tests are useful separate evidence, but they do not replace this five-user study.
