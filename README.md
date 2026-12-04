# Pipkeep

A local CS146S Alpha for keeping friends' restaurant/place recommendations with their original notes or screenshots. This is working local software: captures are saved to SQLite and private source files, not browser mock data.

## First-time setup on your computer

Install [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/en/download). The tested version is **Node 24.22.1**, recorded in `.nvmrc`; the minimum is 22.13.0. Use **pnpm 11.25.0**, pinned in `package.json`, to reproduce the lockfile. If you use nvm, run `nvm install` and `nvm use` inside the cloned folder.

The repository's `pnpm-workspace.yaml` permits the locked esbuild dependency's installation script, which the test/build toolchain needs. You should not need to approve all dependency scripts manually.

Accept the GitHub collaborator invitation and sign in with your own GitHub account before cloning this private repository. Use these commands in a macOS/Linux terminal or Windows PowerShell with Git and Node on PATH; Windows execution has not yet been independently verified:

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

Stop the dev server before starting production on the same port. Ctrl-C stops either server. Your `.data/` records and source files remain on disk. The app intentionally listens only on 127.0.0.1 and does not implement production login or multi-user authorization. Do not expose this Alpha through a public tunnel or deploy its local database to an ephemeral host.

If a command is not found, reopen the terminal after installing its prerequisite. On Windows, if PowerShell blocks an npm/pnpm `.ps1` launcher, use `npm.cmd` / `pnpm.cmd` instead. If port 3000 is occupied, stop your previous Pipkeep terminal with Ctrl-C before restarting. Install Google Chrome only if you want to run the automated browser tests below; it is not required to browse the app.

## Demo walkthrough

1. Click **Add recommendation**. Paste an original note or attach a real JPG/PNG (maximum 10 MB and 16 million pixels).
2. Click **Save original**. The source is already durable before any organization or model request.
3. Enter a place name and any known recommender, location, category and reason. Unknown values stay blank/null. Click **Save details**.
4. Close the dialog and refresh. The record persists. Search for words in the saved source or fields, e.g. `Maya noodles`, and reopen its original.
5. Change the details and verify the source remains unchanged. **Delete recommendation** removes the record and original after confirmation.

The library includes unorganized captures; **To organize** filters them. Organized records are searched on their confirmed details and original note. A saved note that is not organized yet is searched on its original text only and stays marked **Needs review**. Partial keyword matches say which terms were not found. Screenshots without details, sources waiting on unconfirmed AI suggestions, and unclassified sources under a category filter are not searched; they mark the results incomplete.

Search supports eight common singular/plural noun pairs, such as `croissant`/`croissants`; other words keep exact spelling. Category filters group case/accent variants, and queries containing only ignored words ask for a more specific name, dish or location.

## Actual Alpha scope

| Working and verified | Remaining / unverified |
|---|---|
| Persistent note and screenshot capture; immutable source | Supabase Auth, user isolation/RLS and cloud Storage |
| Manual field confirmation/editing, browse, category filter, deletion | Vector embeddings, semantic ranking and query parsing |
| Source-backed keyword close/partial/no-result search | Live model account, model comparison and extraction quality |
| Idempotent capture, revision conflicts, processing lease safety | Full 60-source/60-query evaluation and 5-user study |
| Responsive desktop/mobile UI; keyboard dialogs | Public deployment and actual teammate PR review |
| Optional real OpenAI adapter and SDK-mocked tests | Real OpenAI calls have **not** been performed |

The full-project Technical Specification is the long-term target. Deliberate Alpha differences: Node SQLite/private local files instead of Supabase, manual organization plus keyword search until model credentials are configured, and plain CSS tokens instead of Tailwind. These are tracked scope changes, not claims that the full specification is implemented.

## Optional model connection

Copy `.env.example` to `.env.local` locally, set `OPENAI_API_KEY` without posting it to chat or committing it, then restart. `OPENAI_MODEL` defaults to the specification's `gpt-5.4-mini-2026-03-17`. No key means the UI offers manual organization and the process endpoint returns an explicit unavailable error while preserving the source.

The optional adapter uses actual Responses structured outputs, nullable fields, no tools, source-as-untrusted-data instructions, a 45-second timeout and no automatic retries. Multiple/negative/ambiguous candidates require explicit review. Manual edits cannot be overwritten by another extraction. A key/configuration alone does not establish quality: live integration and held-out evaluation remain separate tasks.

## Checks

```sh
pnpm typecheck
pnpm test:coverage
pnpm test:e2e
pnpm build
pnpm eval:search
```

`pnpm test:supabase` runs the store tests against a real Supabase project, plus checks that the database itself keeps users apart. It needs the three Supabase values from `.env.example` in `.env.local` and the tables from `supabase/migrations/` (paste each file into the project's SQL Editor, in order, and run it). It creates two throwaway users and deletes them afterwards. It does not run in GitHub Actions, which has no keys.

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

## Project map

- `app/api/`: HTTP validation and API routes.
- `lib/store.ts`: SQLite persistence, immutable files, revision/lease guards and cleanup. Every record has an owner, and each owner can only reach their own records.
- `lib/supabase-store.ts`: the same store on Supabase Postgres, for the deployed app. Not used by the app until sign-in lands; screenshots are not stored there yet.
- `supabase/migrations/`: the Postgres table and its row-level security rules.
- `lib/auth.ts`: says which owner a request belongs to. There is no sign-in yet, so it is always the single local owner.
- `lib/search.ts`: deterministic normalized keyword ranking.
- `lib/embeddings.ts`: the Voyage AI client that turns text into vectors, and the text that stands for each record.
- `lib/hybrid-search.ts`: combines the keyword ranking with similarity by meaning and decides close / partial / no match. Falls back to keyword search without a key or when the provider fails.
- `lib/extraction.ts`: optional OpenAI integration, isolated from manual operation.
- `components/`: library, capture and record dialogs.
- `tests/`, `e2e/`: unit/provider-mock and real browser/HTTP integration tests.
- `docs/evidence/`: screenshots from the running app (all example recommendations are synthetic). Regenerate with `node scripts/evidence-screenshots.mjs` while `pnpm dev` is running.
- `docs/ai-development-log.md`: actual prompts, review findings, corrections and validation boundaries.

## Process

Tasks live on the [Notion board](https://app.notion.com/p/41f30087c80340b1b3cc0bfbb1b37230?pvs=204) (viewable by link); open tasks also have a GitHub issue with the same PIP number. We use branches and pull requests for changes. Yiyun owns UX and core application development; Yuxuan owns search, extraction, QA and evaluation; cloud integration and final delivery are shared. The [Alpha report](https://docs.google.com/document/d/1DBdNObAFeAcomh9vI1TVEsRs6xfwpIG2dFaJMwo3PuQ/edit) includes the demo screenshots and backlog snapshot.

## API notes

Contracts are in `docs/superpowers/specs/2026-11-02-alpha-design.md` and `lib/types.ts`. An original is returned as a retained note or `/api/recommendations/{id}/source`; private filesystem paths are not exposed. Each edit requires the returned revision. Image bytes must pass a full decoder before persistence. Keys and raw provider exceptions never appear in client responses.

Reference documentation used: [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [specified model](https://developers.openai.com/api/docs/models/gpt-5.4-mini). These references do not represent live account validation.
