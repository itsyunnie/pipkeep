# Pipkeep deployment

Status on 6 December 2026: [pipkeep.vercel.app](https://pipkeep.vercel.app) deploys automatically from GitHub. Sign-in, the Postgres library and private screenshots are connected to the shared Supabase project. Claude and Voyage keys are configured as server-side secrets in Production and Preview, and the deployed app has completed real provider calls on synthetic inputs. Deployment setup [#29](https://github.com/itsyunnie/pipkeep/issues/29) is closed; human browser acceptance in [#30](https://github.com/itsyunnie/pipkeep/issues/30) remains open.

## Deployment status

- Done: the cloud stack and follow-up fixes #44, #45 and #46 are merged, with CI passing on `main`. Yuxuan approved #46; the Vercel previews for #45 and #46 reached Ready.
- Done: Yiyun accepted the invitation to the team's existing Supabase organization. The shared project is healthy and its `sources` bucket is private, with a 10 MB limit and three storage policies.
- Done: all four files in `supabase/migrations/` are applied to the shared project, and `pnpm test:supabase` passes there. Do not rerun them.
- Done: "Confirm email" is turned off in the shared project. Supabase's built-in mail only delivers to addresses in the project's team, at 2 emails an hour, so outside users could not have confirmed. A new account can sign in straight away; the email address is not verified.

The production smoke run passed 58 automated checks: app sign-in/sign-out, note CRUD, source preservation, two-account API/RLS isolation, and direct upload, retrieval and deletion of a 6.49 MB synthetic PNG. Its two temporary accounts were created through the admin API and removed afterwards, along with their data and uploaded file. One separate hosted quota test passed for concurrent claims and user isolation. See the [production check record](https://github.com/itsyunnie/pipkeep/issues/29#issuecomment-7465979417).

A later production redeploy at the same commit passed 33 separate checks. The note kept its ID, revision and fields; a 6.49 MB screenshot kept its ID and exact original bytes; the signed-in user's quota date and count of 1 remained unchanged. Deletion, sign-out and test-data cleanup passed afterwards. See the [redeploy check (#28)](https://github.com/itsyunnie/pipkeep/issues/28#issuecomment-7466346951).

Separate live-provider checks on 6 December:

- At `02cf102`, a synthetic note was saved, automatically extracted by Claude, and searched with `search_mode: hybrid` and `degraded: false`. The original note was preserved and the AI record became ready.
- At `01b5ecf` (after #51), the real deployed browser flow saved the 29 KB fictional `capture-3.png` study screenshot. Claude returned Casa Azul Tapas, Ines and the Mission, with the unknown category left null. The original screenshot stayed intact and the record became ready. These are integration checks, not extraction-accuracy or participant results.

Four inspected app screenshots are in the [Final evidence folder](evidence/final/README.md), all using fictional sources. A later browser edit changed the screenshot record's category to `Synthetic demo`; reopening its 900×574 original still showed the unchanged source. Keep the earlier 58 core-flow and 33 redeploy check counts separate from these new checks. The redeploy run used the quota RPC and made no provider calls.

At `1b551e3`, a separate live quota check used only the disposable account's authenticated session: after two actual extractions, 18 direct quota RPC claims brought its configured daily allowance to 20. One extraction endpoint request then returned **429 / EXTRACTION_LIMIT**, kept the original note and fields, and left usage at 20. The RPC claims did not call a model. This verifies the endpoint limit separately from the earlier counter-persistence test; it was not a new post-redeploy 429 run.

On December 8, Yiyun completed app sign-up and her nine-step browser flow, including the original 6.30 MB fictional screenshot. [Her #30 record](https://github.com/itsyunnie/pipkeep/issues/30#issuecomment-7534344283) is separate from the automated isolation and redeploy checks above. Yuxuan’s own run and the five-user study remain unrecorded.

## Study environments

| Condition | Public app | Configuration |
|---|---|---|
| Keyword | [pipkeep-study-keyword.vercel.app](https://pipkeep-study-keyword.vercel.app) | Voyage disabled; shared Supabase project and Claude extraction |
| Hybrid | [pipkeep.vercel.app](https://pipkeep.vercel.app) | Voyage enabled; same Supabase project and extracted records |

Both Vercel projects reached Ready at `1b551e3` on 6 December; [main CI passed](https://github.com/itsyunnie/pipkeep/actions/runs/47750230319). Authenticated API checks returned `keyword` and `hybrid` respectively, both with `degraded: false`, for the same account and two synthetic records. The keyword browser check returned the saved Juniper Noodles recommendation for `Maya noodles`. Both sites track `main`, so freeze and record the same commit, model settings and library before the first participant. Avoid merges or environment changes during the sessions; a necessary change needs a separately recorded version.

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

Keep these in Vercel's Production and Preview environments. The Supabase values are configured, and `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY` are saved as secrets. Keep local values in untracked `.env.local`.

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
3. Real automatic extraction and hybrid search passed on synthetic inputs as recorded above. During the teammates' browser checks, also confirm unsupported query details retain their warning and a failed model request leaves the saved source available for manual organization.
4. Save a source, redeploy, then reopen its unchanged original. Delete it and confirm the record and stored image are removed. Sign out and confirm the session no longer opens the library.
5. Automatic `main` deployment and Ready previews for #45/#46 were checked on 6 December. Keep the actual URLs, commit, date and outcomes in #29/#30 when the next changes deploy.
6. The production endpoint returned 429 at 20 attempts in the separate check above; earlier checks covered quota counter persistence and two-account isolation. A post-redeploy endpoint-limit run has not been repeated at `1b551e3`. Keep the same allowance across environments sharing this database. The limit applies to extraction, not to total provider spending or semantic-search calls.
