# Pipkeep

Pipkeep started as a local CS146S Alpha for keeping friends' restaurant/place recommendations with their original notes or screenshots. Local mode saves captures to SQLite and private source files.

Current deployment (6 December 2026): [pipkeep.vercel.app](https://pipkeep.vercel.app) updates automatically from GitHub. At `3059e9e`, 58 automated production checks passed using two disposable synthetic accounts, along with a separate hosted quota test. Another 33 checks passed across an actual production redeploy; the note, screenshot and quota counter survived. These are separate check sets.

Claude and Voyage keys are now configured as server-side secrets for Production and Preview. A synthetic note at `02cf102` was extracted automatically and returned hybrid search with no fallback; a 29 KB synthetic screenshot at `01b5ecf` was also extracted through the deployed browser flow. Both originals stayed intact. At `1b551e3`, both study search modes passed and a controlled extraction request returned 429 at the configured 20-attempt allowance, preserving the note and fields. Yiyun completed production sign-up and her nine-step browser flow on December 8, including a 6.30 MB screenshot; Yuxuan’s separate run remains open in [#30](https://github.com/itsyunnie/pipkeep/issues/30). See the [deployment record](docs/deployment.md) and [synthetic Final screenshots](docs/evidence/final/README.md).

## First-time setup on your computer

Install [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/en/download). Use **Node 24.x**; the tested version is **24.22.1**, recorded in `.nvmrc`. Use **pnpm 11.25.0**, pinned in `package.json`, to reproduce the lockfile. If you use nvm, run `nvm install` and `nvm use` inside the cloned folder.

The repository's `pnpm-workspace.yaml` permits the locked esbuild dependency's installation script, which the test/build toolchain needs. You should not need to approve all dependency scripts manually.

The repository is public, so you can clone it without a collaborator invitation. Collaborators still use their own GitHub accounts to push branches and review PRs. Use these commands in a macOS/Linux terminal or Windows PowerShell with Git and Node on PATH; Windows execution has not yet been independently verified:

```sh
npm install --global pnpm@11.25.0
git clone https://github.com/itsyunnie/pipkeep.git
cd pipkeep
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm seed
pnpm dev
```

Open **http://127.0.0.1:3000**. **No API key, Supabase project, or `.env.local` is needed** for the manual Alpha. Seeding adds seven **fictional, labeled samples** and preserves existing records; omit `pnpm seed` for an empty library. Each computer has its own local library; GitHub shares code, not saved recommendations.

For the optimized build:

```sh
pnpm build
pnpm start
```

Stop the dev server before starting production on the same port. Ctrl-C stops either server. Your `.data/` records and source files remain on disk. The local server listens only on 127.0.0.1. Local mode has no sign-in; do not expose that mode through a public tunnel or deploy its SQLite files to an ephemeral host. Cloud sign-in is configured separately below.

If a command is not found, reopen the terminal after installing its prerequisite. On Windows, if PowerShell blocks an npm/pnpm `.ps1` launcher, use `npm.cmd` / `pnpm.cmd` instead. If port 3000 is occupied, stop your previous Pipkeep terminal with Ctrl-C before restarting. Install Google Chrome only if you want to run the automated browser tests below; it is not required to browse the app.

## Cloud sign-in

Set `PIPKEEP_STORAGE=supabase`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, then restart. Use the project's publishable key; application requests never use `SUPABASE_SECRET_KEY`. Our recommendations table is already created. The app signs in with email/password, verifies the session on every library API request, and uses that user's session for Postgres row-level security. Local mode keeps the existing SQLite library separate.

Enable email/password sign-up in the Supabase project. For the class demo's immediate sign-up flow, email confirmation must be disabled; if confirmation is enabled, the form asks the user to confirm their email and then sign in. Sign-out is available in the library header. Signed-out pages redirect to sign-in and library APIs return 401. Vercel requires complete cloud configuration and cannot fall back to the local library.

Cloud screenshots use private Storage with the image migration below. `pnpm test:e2e:auth` checks login, logout, cookies and two-user API access through a loopback Supabase HTTP fixture. It uses the real SDK but does not validate the hosted project's Auth settings or RLS. The shared-project checks and automated deployed sign-in/sign-out and isolation checks have passed. Those automated accounts were created through the admin API. Yiyun separately verified app sign-up without email confirmation in her December 8 browser run.

Cloud AI uses the separate [extraction allowance migration](docs/extraction-limit.md). The default is 20 attempts per account per UTC day; reaching it keeps the original available for manual organization. The migration is already applied to the shared project, and the hosted concurrent-claim and user-isolation test passed. A user-scoped quota counter also survived an actual production redeploy. Deployed provider calls pass on synthetic inputs, and the extraction endpoint's 429 limit response was checked separately at `1b551e3`.

## Cloud screenshots

The shared project already has all four migrations, including `supabase/migrations/20261204000000_private_sources.sql` for image columns, the private `sources` bucket and its policies. Do not rerun them on the shared project.

Images upload directly to a scoped Supabase URL, then the server checks ownership, size and image contents before saving. The original stays unchanged. Source links go through the signed-in app; short-lived download URLs stay on the server. Deletion hides the record first and can be retried if file cleanup fails. Interrupted or ambiguous uploads may leave unreferenced private files for later cleanup.

`pnpm test:e2e:auth` includes a valid 6 MB screenshot through direct upload, finalization, byte-for-byte source retrieval, cross-user denial and deletion using the local HTTP fixture. [Storage checks](docs/storage-checks.md) records the separate SQL and production results, plus the remaining browser checks.

## Demo walkthrough

1. Click **Add recommendation**. Paste an original note or attach a real JPG/PNG (maximum 10 MB and 16 million pixels).
2. Click **Save original**. The source is already durable before any organization or model request.
3. Enter a place name and any known recommender, location, category and reason. Unknown values stay blank/null. Click **Save details**.
4. Close the dialog and refresh. The record persists. Search for words in the saved source or fields, e.g. `Maya noodles`, and reopen its original.
5. Change the details and verify the source remains unchanged. **Delete recommendation** removes the record and original after confirmation.

The library includes unorganized captures; **To organize** filters them. Organized records are searched on their confirmed details and original note. A saved note that is not organized yet is searched on its original text only and stays marked **Needs review**. Partial keyword matches say which terms were not found. Screenshots without details, sources waiting on unconfirmed AI suggestions, and unclassified sources under a category filter are not searched; they mark the results incomplete.

Search supports eight common singular/plural noun pairs, such as `croissant`/`croissants`; other words keep exact spelling. Category filters group case/accent variants, and queries containing only ignored words ask for a more specific name, dish or location.

## Historical Alpha scope

This table records the Alpha checkpoint. The current cloud status is above.

| Working and verified | Remaining / unverified |
|---|---|
| Persistent note and screenshot capture; immutable source | Hosted Auth/RLS/Storage and redeploy verification |
| Manual field confirmation/editing, browse, category filter, deletion | Vector embeddings, semantic ranking and query parsing |
| Source-backed keyword close/partial/no-result search | Model comparison and held-out extraction quality |
| Idempotent capture, revision conflicts, processing lease safety | Full 60-source/60-query evaluation and 5-user study |
| Responsive desktop/mobile UI; keyboard dialogs | Public deployment and actual teammate PR review |
| Claude adapter and three synthetic screenshot calls reported in [PR #33](https://github.com/itsyunnie/pipkeep/pull/33) | Real-phone screenshots and held-out extraction evaluation |

The full-project Technical Specification is the long-term target. Deliberate Alpha differences: Node SQLite/private local files instead of Supabase, manual organization plus keyword search until model credentials are configured, and plain CSS tokens instead of Tailwind. These are tracked scope changes, not claims that the full specification is implemented.

The [deployment checklist](docs/deployment.md) records Vercel setup and the remaining Final checks.

## Optional model connection

Copy `.env.example` to `.env.local` locally, set `ANTHROPIC_API_KEY` without posting it to chat or committing it, then restart. `ANTHROPIC_MODEL` defaults to `claude-opus-5-5`. The Technical Specification named an OpenAI model; we use Claude with Yuxuan’s API credit (issue #24). With a key, a new capture is read automatically as soon as it is saved, and the result is shown next to the original for review. No key means the UI offers manual organization and the process endpoint returns an explicit unavailable error while preserving the source.

The optional adapter uses the Anthropic SDK's structured outputs, nullable fields, low reasoning effort, no tools, source-as-untrusted-data instructions, a 45-second timeout and no automatic retries. Multiple/negative/ambiguous candidates require explicit review. A record keeps one recommendation; after the chosen one is saved, the other positive candidates from a note can each be saved as their own record with the same original note. Manual edits cannot be overwritten by another extraction. Oversized images are resized or compressed only for the model request; the saved original stays unchanged. The three synthetic screenshot calls in PR #33 are an initial integration check; real screenshots and held-out evaluation remain separate tasks.

## Checks

```sh
pnpm typecheck
pnpm test:coverage
pnpm test:e2e
pnpm build
pnpm eval:search
```

`pnpm test:supabase` runs the store tests against a real Supabase project, plus checks that the database itself keeps users apart. It needs the three Supabase values from `.env.example` in `.env.local` and the tables from `supabase/migrations/`. Our shared project already has them; when setting up a fresh project, paste each file into its SQL Editor, in order, and run it. It creates two throwaway users and deletes them afterwards. It does not run in GitHub Actions, which has no keys.

Typecheck, unit coverage, browser tests and build also run in GitHub Actions on every pull request. Browser tests use installed Google Chrome, port 3100, a separate build directory and a fresh `pipkeep-e2e-*` directory in the operating system's temporary folder; they do not delete your demo data. If Chrome is unavailable, install it before running browser tests. The commands avoid Unix-only test launchers, but Windows execution has not yet been independently verified. Coverage measures `lib/` unit-test code only, not UI coverage or model quality.

## Search

Without a Voyage key, search matches the words of the query against saved details and notes. With `VOYAGE_API_KEY` set, it also compares by meaning, so "that Italian place in NYC" finds a note that only says "handmade pasta" and "New York". Each record's vector is made once and remade only when its text changes; a search sends the query, and any records that still need a vector, to Voyage. If Voyage fails or is rate-limited, the search uses keywords only and the results say so.

The two rankings are fused, and each result is labelled:

- **close**: every searchable word of the query is in the record.
- **partial**: the record shares a word about the subject, is similar in meaning, or comes from the person the query names, but some query words are unverified. Those words are listed. Similarity helps find a record; it does not confirm extra details.
- left out: a record that only shares the place, or nothing. A search for something never saved returns no result.

A Voyage account without a payment method is limited to 3 requests a minute, which is not enough for a demo. Adding a payment method lifts the limit; the free allowance still applies.

## Search evaluation

`pnpm eval:search` scores keyword search on 20 synthetic records and 33 development queries in `evals/search/dev-set.json`. Each query labels acceptable IDs, the expected close/partial/none outcome, and any missing information a partial match must explain. Top-1 / top-3 measure IDs only; full-response quality also checks the first result's outcome and warning. `pnpm eval:search --hybrid` scores the combined search (needs a Voyage key); a second file replaces the queries, for example `pnpm eval:search evals/search/dev-set.json evals/search/check-queries.json --hybrid`.

Keyword results and `voyage-4` similarity scores were measured on 28 November 2026 on the same 20 synthetic records. Hybrid rows below replay those saved scores offline on 4 December with conservative partial labels; no new model calls. "Full response" means the first result is an expected record, the close/partial/none label is right and a partial match names what is missing.

| Queries | Search | Top-1 | Top-3 | Full response | Results for something never saved | Unsupported detail called close |
|---|---|---|---|---|---|---|
| First 33 (the rule was designed on these) | keyword | 23/29 | 27/29 | 16/33 | 3/4 | 0/6 |
| | hybrid | 29/29 | 29/29 | 22/33 | 0/4 | 0/6 |
| Second 24 (the rule was revised on these) | keyword | 14/19 | 17/19 | 8/24 | 2/5 | 0/5 |
| | hybrid | 19/19 | 19/19 | 13/24 | 0/5 | 0/5 |
| Third 21 (ranking not tuned on these) | keyword | 9/16 | 13/16 | 8/21 | 3/5 | 0/4 |
| | hybrid | 15/16 | 15/16 | 13/21 | 1/5 | 0/4 |

These are development results, not acceptance results: the records are synthetic, Claude Code wrote and labelled the second and third batches, and the spec's held-out set does not exist yet. The write-up, the model comparison and the known failures are in `evals/search/results/`. The measured similarity scores are saved in `evals/search/similarities.json`. Run `pnpm eval:search --saved` to replay them without a key; pass either query file for the other batches. Retrieval stays the same, but many valid paraphrases now remain partial. The old scores and the offline replay are both kept in `evals/search/results/`.

## Extraction evaluation

`pnpm eval:extraction` sends each source in `evals/extraction/dev-set.json` to the configured model and scores the fields it returns. It reads the key from `.env.local`; without one it measures nothing and says so. Set `ANTHROPIC_MODEL` to compare models. A dataset file can be given as an argument; its screenshots are read from that file's own folder. Completed runs save the structured responses, prompt, labels and scores in `.data/evals/` for rescoring; this folder stays local. Review any outputs before sharing them. The responses of the 4 December development runs, which use only synthetic sources, are committed next to their score reports in `evals/extraction/results/`.

The set has 40 synthetic sources: the 20 notes of the search set, 10 harder notes, and 10 mock chat screenshots (missing fields, a warning, hearsay, several places in one message, a group chat, no recommendation, an instruction hidden in the message, Chinese, screen clutter). Labels follow the source only. The two rates and their targets come from the Technical Specification:

- **Supported fields correct** (target ≥ 90%): of the fields the source supports, how many the model got right. Leaving one empty counts as wrong.
- **Unsupported among filled-in fields** (target ≤ 5%): of the fields the model filled in, how many the source does not support. An empty output cannot pass.

With the labels corrected on 4 December 2026, one run per model on prompt 2 ([details and limits](evals/extraction/results/2026-12-04-dev.md)):

| Model | Supported fields correct | Unsupported among filled-in | Median time | Cost of 40 sources |
|---|---|---|---|---|
| `claude-opus-5-5` | 98.2% | 1.8% | 1.8 s | $0.37 |
| `claude-sonnet-5-5` | 95.1% | 4.2% | 2.0 s | $0.18 |
| `claude-haiku-5-5` | 98.2% | 7.8% (misses the target) | 1.5 s | $0.01 |

Haiku fills in categories the source does not state, so the default stays `claude-opus-5-5`.

Historical scores under the original category labels, measured on 22 November 2026, one run per model per prompt ([details and limits](evals/extraction/results/2026-11-22-dev.md)). Prompt 2 adds one sentence saying what a category is; nothing else changed.

| Model | Prompt | Supported fields correct | Unsupported among filled-in | Median time | Cost of 40 sources |
|---|---|---|---|---|---|
| `claude-opus-5-5` | 1 | 97.3% | 2.4% | 2.3 s | $0.35 |
| `claude-opus-5-5` | 2 | 100.0% | 0.6% | 2.1 s | $0.37 |
| `claude-sonnet-5-5` | 1 | 94.6% | 6.8% | 1.9 s | $0.18 |
| `claude-sonnet-5-5` | 2 | 96.6% | 3.0% | 1.9 s | $0.18 |
| `claude-haiku-5-5` | 1 | 95.9% | 4.8% | 1.5 s | $0.01 |
| `claude-haiku-5-5` | 2 | 99.3% | 1.7% | 1.4 s | $0.01 |

The category labels were corrected on 4 December: explicit place types now count as required, and dishes, cuisines and guessed types are unsupported. The old runs kept score reports but not structured responses, so these numbers cannot be rescored and must not be used as current accuracy. The current numbers are the 4 December rerun above.

These are development-set numbers from synthetic sources, and the prompt was changed after looking at the same sources, so they are not the held-out acceptance result. Reasons are checked by key phrase, so an invented detail inside an otherwise correct reason is not caught.

## Project map

- `app/api/`: HTTP validation and API routes.
- `lib/store.ts`: SQLite persistence, immutable files, revision/lease guards and cleanup. Every record has an owner, and each owner can only reach their own records.
- `lib/supabase-store.ts`: the same store on Supabase Postgres, for the deployed app. Used in cloud mode with the signed-in user’s session; private screenshots are validated before a record is saved.
- `supabase/migrations/`: the Postgres table and its row-level security rules.
- `lib/auth.ts`: says which owner a request belongs to. Cloud mode verifies the Supabase session; local mode uses the single local owner.
- `lib/search.ts`: deterministic normalized keyword ranking.
- `lib/embeddings.ts`: the Voyage AI client that turns text into vectors, and the text that stands for each record.
- `lib/hybrid-search.ts`: combines the keyword ranking with similarity by meaning and decides close / partial / no match. Falls back to keyword search without a key or when the provider fails.
- `lib/extraction.ts`: optional Claude integration, isolated from manual operation.
- `components/`: library, capture and record dialogs.
- `tests/`, `e2e/`: unit/provider-mock and real browser/HTTP integration tests.
- `docs/evidence/`: screenshots from the running app (all example recommendations are synthetic). Regenerate with `node scripts/evidence-screenshots.mjs` while `pnpm dev` is running.
- `docs/ai-development-log.md`: actual prompts, review findings, corrections and validation boundaries.

## Process

Tasks live on the [Notion board](https://app.notion.com/p/41f30087c80340b1b3cc0bfbb1b37230?pvs=204) (viewable by link); open tasks also have a GitHub issue with the same PIP number. We use branches and pull requests for changes. Yiyun owns UX and core application development; Yuxuan owns search, extraction, QA and evaluation; cloud integration and final delivery are shared. The [Alpha report](https://docs.google.com/document/d/1DBdNObAFeAcomh9vI1TVEsRs6xfwpIG2dFaJMwo3PuQ/edit) includes the demo screenshots and backlog snapshot.

Final preparation is in the [demo runbook](docs/final-demo.md), [user-study protocol](docs/user-study.md) and [acceptance evaluation protocol](evals/acceptance/README.md). These are plans and blank recording sheets; teammate browser acceptance, held-out results and participant observations still need to be collected.

The study environments are [keyword](https://pipkeep-study-keyword.vercel.app) and [hybrid](https://pipkeep.vercel.app). Both were checked at `1b551e3` with the same account/library and the expected response mode, without fallback. Both track `main`: record and freeze the same commit and settings before the first session, and avoid merges or configuration changes during the study.

The [Final Report instructions](https://docs.google.com/document/d/14OW9uXH4dsV4oRHWtn21oCHi8RnKL0z9oKR1WOf4JOg/edit) require a **4+ page business/requirements section plus around 1–2 pages of reflection**, combined into one Gradescope document by **10 December, 11:59 PM**. Cover target users, final architecture and proposal changes, agent-readiness setup, deployed screenshots/video, and the reflection prompts in the [report checklist](docs/final-demo.md#final-report-checklist). The 5–8 minute demo is a separate deliverable. The original 60-source/60-query target remains visible; the smaller planned real-source check must be reported at its actual size.

## API notes

Contracts are in `docs/superpowers/specs/2026-11-02-alpha-design.md` and `lib/types.ts`. An original is returned as a retained note or `/api/recommendations/{id}/source`; private filesystem paths are not exposed. Each edit requires the returned revision. Image bytes must pass a full decoder before persistence. Keys and raw provider exceptions never appear in client responses.

Reference documentation used: [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [Claude structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). These references do not represent live account validation.

Confirming a candidate sends its `candidate_index` with the existing revision and fields. Other positive suggestions stay on the saved record. `POST /api/recommendations/{id}/candidates` accepts `{revision, candidate_index}` and saves a retained note suggestion using the owner's original source; retries and reopening reuse the same capture. Screenshot suggestions still require adding the original image again.
