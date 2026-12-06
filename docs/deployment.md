# Pipkeep deployment

Status on 6 December 2026: [pipkeep.vercel.app](https://pipkeep.vercel.app) was checked at `main` commit `3059e9e`, with automatic GitHub deployments. Sign-in, the Postgres library and private screenshots are connected to the shared Supabase project. Claude and Voyage keys are still missing from Vercel, so automatic extraction and search by meaning are not enabled there. Track deployment in [#29](https://github.com/itsyunnie/pipkeep/issues/29) and human browser acceptance in [#30](https://github.com/itsyunnie/pipkeep/issues/30).

## Deployment status

- Done: the cloud stack and follow-up fixes #44, #45 and #46 are merged, with CI passing on `main`. Yuxuan approved #46; the Vercel previews for #45 and #46 reached Ready.
- Done: Yiyun accepted the invitation to the team's existing Supabase organization. The shared project is healthy and its `sources` bucket is private, with a 10 MB limit and three storage policies.
- Done: all four files in `supabase/migrations/` are applied to the shared project, and `pnpm test:supabase` passes there. Do not rerun them.
- Done: "Confirm email" is turned off in the shared project. Supabase's built-in mail only delivers to addresses in the project's team, at 2 emails an hour, so outside users could not have confirmed. A new account can sign in straight away; the email address is not verified.

The production smoke run passed 58 automated checks: app sign-in/sign-out, note CRUD, source preservation, two-account API/RLS isolation, and direct upload, retrieval and deletion of a 6.49 MB synthetic PNG. Its two temporary accounts were created through the admin API and removed afterwards, along with their data and uploaded file. One separate hosted quota test passed for concurrent claims and user isolation. See the [production check record](https://github.com/itsyunnie/pipkeep/issues/29#issuecomment-7465979417).

A later production redeploy at the same commit passed 33 separate checks. The note kept its ID, revision and fields; a 6.49 MB screenshot kept its ID and exact original bytes; the signed-in user's quota date and count of 1 remained unchanged. Deletion, sign-out and test-data cleanup passed afterwards. See the [redeploy check (#28)](https://github.com/itsyunnie/pipkeep/issues/28#issuecomment-7466346951).

Still open: production sign-up, human browser acceptance in #30, provider keys and live AI checks. The redeploy check used the quota RPC and made no provider calls; the deployed extraction endpoint and its 429 response remain unverified.

## Vercel settings

`itsyunnie/pipkeep` is connected to Yiyun's Vercel account on the Hobby plan. The setup uses these settings:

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

Keep these in Vercel's Production and Preview environments. The Supabase values are configured; `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY` are still pending. Keep local values in untracked `.env.local`.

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
2. For human acceptance in #30, use two actual browser accounts and check app sign-up. Sign in, save a note and screenshot, edit details, search, and reopen the original. Confirm account B cannot read, edit, delete or open account A's source, including direct API requests. Signed-out library API requests should return 401.
3. With provider keys configured, check automatic extraction and semantic search on synthetic inputs. Unknown details should stay blank and unsupported query details should retain their warning. A failed model request must leave the saved source available for manual organization.
4. Save a source, redeploy, then reopen its unchanged original. Delete it and confirm the record and stored image are removed. Sign out and confirm the session no longer opens the library.
5. Automatic `main` deployment and Ready previews for #45/#46 were checked on 6 December. Keep the actual URLs, commit, date and outcomes in #29/#30 when the next changes deploy.
6. In a controlled preview, verify the deployed extraction endpoint reaches the provider up to its allowance and returns 429 afterwards, including after redeployment, with separate allowances for two accounts. The quota RPC counter itself already passed the production persistence check. Keep the same allowance across environments sharing this database. The limit applies to extraction, not to total provider spending or semantic-search calls.
