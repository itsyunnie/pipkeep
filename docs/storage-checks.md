# Private screenshot checks

Run `pnpm test:coverage`, `pnpm test:e2e`, `pnpm test:e2e:auth` and `pnpm build` normally. The Auth browser suite uses a loopback HTTP fixture, including a valid 6 MB PNG through upload, capture, private source retrieval and deletion. It does not contact the team's project.

The migration was checked with PGlite 0.6.1 on Node 24.22.1: 18 checks passed. To repeat on macOS/Linux from the repository root without adding a project dependency:

```sh
pipkeep_sql_dir=$(mktemp -d)
npm install --prefix "$pipkeep_sql_dir" --ignore-scripts --no-package-lock @electric-sql/pglite@0.6.1
cp tests/sql/private-storage.mjs "$pipkeep_sql_dir/check.mjs"
node "$pipkeep_sql_dir/check.mjs" "$PWD/supabase/migrations"
```

The checks execute the migrations and policies in local PostgreSQL as `authenticated`, without superuser or RLS-bypass privileges. Auth users and Storage tables are stand-ins. This checks SQL constraints and policies, not hosted Storage or signed-token behavior.

## Shared-project status and remaining deployment checks

- Done: `20261204000000_private_sources.sql` is applied, along with the records, vector and extraction allowance migrations. Do not rerun them on the shared project.
- Done: `pnpm test:supabase` passed on the shared project using two disposable users. The application never uses the test-only secret key.
- Use two actual browser accounts on the deployed app: save a screenshot, reopen its exact original, confirm the other account's source request is denied, then delete it and check Storage.
- Save a source, redeploy, and reopen it. Record the URL/date in issue #30.

App-issued upload URLs do not overwrite. Originals and ownership are immutable through the app and ordinary Storage policies. This is not tamper-proof storage against an owner deliberately issuing custom Storage capabilities. Unfinished uploads can leave unreferenced private files; failed or uncertain saves preserve them for retry.
