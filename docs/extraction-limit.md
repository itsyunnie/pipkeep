# Cloud extraction allowance

Cloud accounts get 20 extraction attempts per UTC day by default. The server-only `PIPKEEP_DAILY_EXTRACTION_LIMIT` setting accepts 1–100. Invalid settings stop extraction instead of disabling the limit. Local mode keeps its existing manual/optional AI flow without Supabase.

After the record's processing lease is acquired, the server calls `claim_extraction` using the signed-in user's Supabase session. One atomic Postgres upsert claims a slot before the model request. The owner comes from `auth.uid()` and the day comes from the database clock. Counters survive app restarts and are shared across server instances.

Users can read only their own counter through RLS and cannot insert, edit or delete counters directly. The small `SECURITY DEFINER` function has a fixed empty search path and is executable only by authenticated users. Calling the RPC directly can consume extra slots for the caller, but cannot refund them, affect another user, or change the limit the app passes. The application uses no service-role key. See [Supabase's function security guidance](https://supabase.com/docs/guides/database/functions).

The limit returns HTTP 429 with `EXTRACTION_LIMIT` and explains the 00:00 UTC reset. The source remains saved and manual editing is still available. Missing migration, malformed replies or database outages return 503 without calling the model. The quota request times out after five seconds and is not automatically retried. Failed model calls and uncertain reservations count toward the allowance to avoid issuing extra paid calls on retries. This is a per-account extraction limit, not a global spending cap or a limit on semantic-search calls.

The process route allows 120 seconds, with separate 15-second source, 5-second quota and 45-second model timeouts. The source is downloaded before the 55-second processing lease starts. Use Vercel Fluid Compute; its [Hobby duration limit](https://vercel.com/docs/functions/configuring-functions/duration#duration-limits) supports this setting. Slow hosted requests still need a live check.

## Setup and checks

As of 6 December, `supabase/migrations/20261204010000_extraction_usage.sql` is already applied to the shared project; do not rerun it. One hosted concurrency test passed: 12 claims at a limit of 3 allowed 3 and denied 9, with separate user allowances and direct counter writes denied. Keep the same allowance setting for Preview and Production when they share Supabase; their accounts then share the daily counters.

Focused automated tests:

```sh
pnpm exec vitest run tests/extraction-limit.test.ts tests/extraction-route.test.ts
```

For local PostgreSQL checks without adding a product dependency:

```sh
pipkeep_quota_dir=$(mktemp -d)
npm install --prefix "$pipkeep_quota_dir" --ignore-scripts --no-package-lock @electric-sql/pglite@0.6.1
cp tests/sql/extraction-usage.mjs "$pipkeep_quota_dir/check.mjs"
node "$pipkeep_quota_dir/check.mjs" "$PWD/supabase/migrations"
```

The SQL checks cover the cap, separate users, direct-write denial, unsigned calls, previous-day counters and reopening a persistent database. Supabase Auth uses stand-ins, and PGlite queues requests on one connection; this does not replace a hosted multi-connection check.

For an explicit rerun, add `PIPKEEP_LIVE_USAGE_TESTS=1` to untracked `.env.local` alongside the existing hosted-test credentials, then run:

```sh
node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/supabase-usage.test.ts
```

This opt-in test creates two disposable users, sends concurrent quota claims through separate HTTP clients, checks isolation and prevents direct counter resets, then deletes the users. It makes no model calls. Remove the opt-in setting afterwards; if the run is interrupted, remove only the test users whose emails start with `pipkeep-usage-`.

After integration and migration, use disposable accounts in a controlled preview with the allowance set to 2: the first two extractions should reach the provider and the third should return 429, including after a redeploy. Another user's allowance should remain separate. Confirm that blocked records still open and accept manual details. On 6 December, a separate production redeploy check preserved the signed-in user’s quota date and count of 1, using the quota RPC without model calls. The deployed extraction endpoint, provider-reaching allowance and 429 response still need a live check. Yuxuan approved and merged #41; the hosted quota test made no model calls.
