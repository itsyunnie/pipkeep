# Pipkeep deployment

Status on 6 December 2026: the repository is public and `main` contains the cloud app: sign-in, the Postgres library, private screenshots, the daily extraction allowance, Claude extraction and search by meaning (#34 to #39 and #41 are merged). It runs as the local Alpha unless `PIPKEEP_STORAGE=supabase` is set. The cloud flow has been run locally against the shared Supabase project with two throwaway accounts; it is not deployed or verified on Vercel yet. Track deployment in [#29](https://github.com/itsyunnie/pipkeep/issues/29) and live checks in [#30](https://github.com/itsyunnie/pipkeep/issues/30).

## Before deploying the app

- Done: #33 to #39 and #41 are merged, with the combined checks passing on `main`.
- Done: Yiyun accepted the invitation to the team's existing Supabase organization. The shared project is healthy and its `sources` bucket is private, with a 10 MB limit and three storage policies.
- Done: all four files in `supabase/migrations/` are applied to the shared project, and `pnpm test:supabase` passes there. Do not rerun them.
- Done: "Confirm email" is turned off in the shared project. Supabase's built-in mail only delivers to addresses in the project's team, at 2 emails an hour, so outside users could not have confirmed. A new account can sign in straight away; the email address is not verified.

## Vercel settings

Import `itsyunnie/pipkeep` from Yiyun's Vercel account. Use the Hobby plan and the following settings:

| Setting | Value |
|---|---|
| Project name | `pipkeep` |
| Framework | Next.js |
| Root directory | Repository root (`.`) |
| Production branch | `main` |
| Node.js | `24.x`, also pinned in `package.json` |
| Install command | `pnpm install --frozen-lockfile` |
| Build command | `pnpm build` |
| Output directory | Next.js default; leave the override off |
| Functions | Fluid Compute enabled for the extraction route's 120-second maximum |

Set `ENABLE_EXPERIMENTAL_COREPACK=1` for Production and Preview so Vercel uses the `pnpm@11.25.0` version in `package.json`. Node is pinned because an open-ended engine range can override Vercel's selected runtime. No `vercel.json` is needed for these standard Next.js settings. See Vercel's [build settings](https://vercel.com/docs/builds/configure-a-build#corepack) and [Node.js version rules](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## Environment variables

Configure these in Vercel's Production and Preview environments after the cloud branches are integrated. Keep local values in untracked `.env.local`.

| Name | Purpose |
|---|---|
| `PIPKEEP_STORAGE` | Set to `supabase`; Vercel must not use the local library |
| `NEXT_PUBLIC_SUPABASE_URL` | The team's existing project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Its publishable key, never a secret/service-role key |
| `ANTHROPIC_API_KEY` | Server-side Claude extraction |
| `ANTHROPIC_MODEL` | Optional extraction model override |
| `PIPKEEP_DAILY_EXTRACTION_LIMIT` | After the quota change: extraction attempts per account per UTC day, default 20 |
| `VOYAGE_API_KEY` | Server-side semantic search |
| `VOYAGE_MODEL` | Optional embedding model override |

Do not add `SUPABASE_SECRET_KEY` to the deployment; it is only used locally for the explicit hosted test setup. Do not set `PIPKEEP_DATA_DIR` on Vercel. Without model keys, manual organization and keyword search remain available after cloud storage is configured. Use synthetic records for Preview checks; with the same Supabase project, previews share the database. Redeploy after changing environment variables.

## Checks on the deployed app

1. Run `pnpm typecheck`, `pnpm test:coverage`, `pnpm test:e2e`, `pnpm test:e2e:auth` and `pnpm build` on the integrated branch. Run `pnpm test:supabase` against the shared project with local test credentials; it creates and removes disposable users.
2. Use two real browser accounts. Sign in, save a note and screenshot, edit details, search, and reopen the original. Confirm account B cannot read, edit, delete or open account A's source, including direct API requests. Signed-out library API requests should return 401.
3. With provider keys configured, check automatic extraction and semantic search on synthetic inputs. Unknown details should stay blank and unsupported query details should retain their warning. A failed model request must leave the saved source available for manual organization.
4. Save a source, redeploy, then reopen its unchanged original. Delete it and confirm the record and stored image are removed. Sign out and confirm the session no longer opens the library.
5. Confirm a merged PR deploys from `main` automatically, and a PR from each teammate gets a preview. Record the actual URLs, commit, date and outcomes in #29/#30; local HTTP fixtures do not complete these live checks.
6. In a controlled preview, verify that the extraction allowance survives redeployment and is separate for two accounts. Keep the same allowance across environments sharing this database. The limit applies to extraction, not to total provider spending or semantic-search calls.
