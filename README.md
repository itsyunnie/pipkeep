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

Stop the dev server before starting production on the same port. Ctrl-C stops either server. Your `.data/` records and source files remain on disk. The local server listens only on 127.0.0.1. Local mode has no sign-in; do not expose that mode through a public tunnel or deploy its SQLite files to an ephemeral host. Cloud sign-in is configured separately below.

If a command is not found, reopen the terminal after installing its prerequisite. On Windows, if PowerShell blocks an npm/pnpm `.ps1` launcher, use `npm.cmd` / `pnpm.cmd` instead. If port 3000 is occupied, stop your previous Pipkeep terminal with Ctrl-C before restarting. Install Google Chrome only if you want to run the automated browser tests below; it is not required to browse the app.

## Cloud sign-in

Set `PIPKEEP_STORAGE=supabase`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, then restart. Use the project's publishable key; application requests never use `SUPABASE_SECRET_KEY`. Our recommendations table is already created. The app signs in with email/password, verifies the session on every library API request, and uses that user's session for Postgres row-level security. Local mode keeps the existing SQLite library separate.

Enable email/password sign-up in the Supabase project. For the class demo's immediate sign-up flow, email confirmation must be disabled; if confirmation is enabled, the form asks the user to confirm their email and then sign in. Sign-out is available in the library header. Signed-out pages redirect to sign-in and library APIs return 401. Vercel requires complete cloud configuration and cannot fall back to the local library.

Cloud screenshots use private Storage after the additional image migration below. `pnpm test:e2e:auth` checks login, logout, cookies and two-user API access through a loopback Supabase HTTP fixture. It uses the real SDK but does not validate the hosted project's Auth settings or RLS. Those checks still need the shared project and real test accounts.

Cloud AI also needs the separate [extraction allowance migration](docs/extraction-limit.md). The default is 20 attempts per account per UTC day; reaching it keeps the original available for manual organization. The migration and hosted check are still pending.

## Cloud screenshots

The shared project already has its records and vector tables. Apply only the new `supabase/migrations/20261204000000_private_sources.sql` migration for image columns, the private `sources` bucket and its policies; it has not been applied yet.

Images upload directly to a scoped Supabase URL, then the server checks ownership, size and image contents before saving. The original stays unchanged. Source links go through the signed-in app; short-lived download URLs stay on the server. Deletion hides the record first and can be retried if file cleanup fails. Interrupted or ambiguous uploads may leave unreferenced private files for later cleanup.

`pnpm test:e2e:auth` includes a valid 6 MB screenshot through direct upload, finalization, byte-for-byte source retrieval, cross-user denial and deletion using the local HTTP fixture. [Storage checks](docs/storage-checks.md) describes the separate SQL checks and the live checks still needed.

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
| Persistent note and screenshot capture; immutable source | Hosted Auth/RLS/Storage and redeploy verification |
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

`pnpm test:supabase` runs the store tests against a real Supabase project, plus checks that the database itself keeps users apart. It needs the three Supabase values from `.env.example` in `.env.local` and the table from `supabase/migrations/`. Our shared project already has this table; run the migration only when setting up a fresh project. It creates two throwaway users and deletes them afterwards. It does not run in GitHub Actions, which has no keys.

Typecheck, unit coverage, browser tests and build also run in GitHub Actions on every pull request. Browser tests use installed Google Chrome, port 3100, a separate build directory and a fresh `pipkeep-e2e-*` directory in the operating system's temporary folder; they do not delete your demo data. If Chrome is unavailable, install it before running browser tests. The commands avoid Unix-only test launchers, but Windows execution has not yet been independently verified. Coverage measures `lib/` unit-test code only, not UI coverage or model quality.

## Search evaluation

`pnpm eval:search` scores 20 synthetic records and 33 development queries in `evals/search/dev-set.json`. Each query labels acceptable IDs, the expected close/partial/none outcome, and any missing information a partial match must explain. Top-1 / top-3 measure IDs only; full-response quality also checks the first result's outcome and warning.

The Alpha keyword baseline is **23/29 top-1**, **27/29 top-3**, and **16/33 full responses**. Of six mistaken-memory cases, two have the correct first result and warning. For four strict no-answer queries, search returns **3/4 false matches** (all partial; **0/4 false close matches**). These are remaining keyword limitations. Tests keep the dataset counts and measured rates from regressing. Semantic search (PIP-13) and the separate held-out evaluation remain later work; this development set is not the formal 60-source/60-query evaluation.

## Project map

- `app/api/`: HTTP validation and API routes.
- `lib/store.ts`: SQLite persistence, immutable files, revision/lease guards and cleanup. Every record has an owner, and each owner can only reach their own records.
- `lib/supabase-store.ts`: the same store on Supabase Postgres, for the deployed app. Used in cloud mode with the signed-in user’s session; private screenshots are validated before a record is saved.
- `supabase/migrations/`: the Postgres table and its row-level security rules.
- `lib/auth.ts`: says which owner a request belongs to. Cloud mode verifies the Supabase session; local mode uses the single local owner.
- `lib/search.ts`: deterministic normalized keyword ranking.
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
