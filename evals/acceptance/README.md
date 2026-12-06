# Final acceptance evaluation

Protocol prepared on 4 December 2026. The datasets and measured Final results are **not complete**. These thresholds come from our [Technical Specification](https://docs.google.com/document/d/1Lwa9Z8ehxtWB-eFZESdlqLtD6viDHfQjnkBUuMYIPRY/edit); they are project commitments, not universal numerical grading thresholds imposed on every class project. The [Final Demo instructions](https://docs.google.com/document/d/1dhGu2UkCRFt30d9hiOTeas_14vpuhrvMYaAuowVwK6g/edit) ask us to explain our goals and measurements.

## Freeze the data before tuning

1. Collect **60 consented, de-identified sources** and **60 queries**. Human reviewers label the supported fields, accepted aliases, explicit nulls, acceptable result IDs and no-answer cases. Include difficult and missing-information cases, not only clear recommendations. Keep consent records and original private material outside the public repository.
2. Split **each** collection into **20 development / 40 held-out** items before tuning. The 40 held-out queries contain **30 answerable and 10 strict no-answer** queries. Keep duplicates or variants of the same source/conversation in one split, and record the mapping between queries and sources.
3. Save the split manifest, dataset hashes, label-review date and reviewers. Keep held-out labels out of prompt and threshold tuning. The existing 40 synthetic extraction examples and 78 search queries have already informed development and cannot be renamed held-out.
4. On development data, compare at least two extraction model/configurations and at least two query-parsing model/configurations as the specification proposes. Choose using quality, latency and cost. The current search PR uses deterministic hints rather than model query parsing: either complete that comparison or record the scope change and rationale in the report. Do not count a comparison of embedding models as query-parsing evaluation.
5. Freeze the code commit, extraction prompt/hash, model IDs and settings, embedding dimensions/model, ranking thresholds and scorer version. Both teammates check the labels and run setup before opening held-out results.

## Extraction: 40 held-out sources

Run the frozen extractor once per source and retain complete structured responses, errors, time and token usage. Keep raw responses and source material in a private/untracked location such as `.data/evals/`. The corrected evaluator added in [PR #35](https://github.com/itsyunnie/pipkeep/pull/35) saves the prompt, labels and responses for future runs; check that the integrated version still does so.

| Metric | Definition | Project target |
|---|---|---|
| Supported fields correct | Correctly recovered reference fields / all non-null reference fields | ≥90% |
| Unsupported populated fields | Populated output fields not fully supported by the source / all populated output fields | ≤5% |
| Request failures | Failed or invalid extraction requests, reported with their source IDs | Report all failures separately |

An omitted required field counts wrong. A missed candidate's supported fields stay in the denominator. An extra candidate's populated fields count in the output denominator and are unsupported unless the human reference is found to be wrong. Empty output cannot pass by having no unsupported fields. The specification states that failed requests fail acceptance; preserve those cases in the report.

Use [extraction-review-template.csv](extraction-review-template.csv) to review **whole values**, including each clause in a reason. Matching one required phrase does not make an invented extra detail supported. Add a row for every reference field, including omissions, and rows for extra output fields/candidates. Count each populated output field once; do not duplicate it when adjudicating a disagreement. In this sheet, `1` means yes, `0` means no, and blank means not reviewed. Both reviewers resolve disagreements before aggregating results.

Keep automated key-phrase scores and the human-adjudicated full-value scores distinct. Record corrections to labels with reasons; do not silently change labels to fit output. A held-out label or implementation change requires a clearly versioned rerun, and any later tuning on those examples changes their held-out status.

## Search: 40 held-out queries

Use the same frozen library and **identical extracted text** for keyword and hybrid runs. Save each query's returned IDs in rank order, close/partial/none outcome, warnings, response mode, duration and errors. Do not fix extracted fields differently between modes. A hybrid request that falls back to keywords must be labelled as a fallback, not counted as successful hybrid acceptance.

| Metric | Definition | Project target |
|---|---|---|
| Top-3 hits | Answerable queries with at least one acceptable ID in the first three results / 30 | At least 24/30, **and more hits than frozen keyword search** |
| No-answer false matches | Strict no-answer queries returning **any candidate**, including a partial result / 10 | At most 1/10 |
| Request failures | Failed requests or unavailable responses | Report all failures separately |

Report both systems' counts on the same queries. Also report top-1, full-response outcomes and unsupported-detail warnings separately; these explain retrieval quality but do not replace the two specified search targets. A record with a partial warning is still a false match when the correct response is no candidate at all. Store failures and provider failures cannot become successful empty results.

## What the current evidence means

- [PR #35](https://github.com/itsyunnie/pipkeep/pull/35): 40 synthetic development sources and historical model comparisons. Categories were relabelled on 4 December and all three models were rerun on the corrected labels the same day, with full responses kept (`evals/extraction/results/2026-12-04-dev.md`). The November runs kept no responses and are historical.
- [PR #37](https://github.com/itsyunnie/pipkeep/pull/37): 20 synthetic records with three development query batches. The December 4 saved-vector replay gives hybrid full-response counts 22/33, 13/24 and 13/21; these are not held-out acceptance results.
- Unit tests, local HTTP fixtures and local PostgreSQL checks verify useful behavior. They do not establish hosted Auth/Storage isolation, model quality or real-user usability.

Before reporting acceptance, add a compact results summary with date, dataset/split hashes, commit, prompt/model settings, reviewer names, counts, failed cases, latency and token-based cost assumptions. Mark each target met or unmet. If a target is missed, explain the failure and planned fix without calling the project fully accepted.

The separate [five-user study](../../docs/user-study.md) measures capture time, retrieval tasks, corrections and reuse intent. Follow [deployment.md](../../docs/deployment.md) for hosted checks and [final-demo.md](../../docs/final-demo.md) for the presentation.
