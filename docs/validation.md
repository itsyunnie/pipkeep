# Alpha validation - 2 November 2026

Verified in this session on macOS with Node 24.22.1, Next.js 16.4.3 and Google Chrome.

| Check | Observed result | Scope |
|---|---|---|
| TypeScript | Passed | Current product and tests |
| Vitest | 60 tests passed in 5 files | Persistence, revision/lease handling, image validation, search, local HTTP boundary, optional provider adapter |
| Unit coverage | 96.89% lines (156/161), 89.62% branches (216/241) | `lib/` only; excludes UI and real provider quality |
| Playwright | 6 scenarios passed | Real UI/HTTP, isolated data, desktop and 390px mobile layout |
| Production build | Passed | Local Node deployment; not cloud integration |
| Evidence capture | 5 screenshots; 0 browser page errors | Seeded fictional samples, clearly labeled in UI |

Browser scenarios: note capture and refresh persistence; source-preserving edit/search/delete; actual PNG upload and byte-identical source retrieval; absent model key with retained source; corrupt image and foreign-origin rejection; repeated capture versus distinct records; stale revision rejection; mobile overflow/Escape/focus return.

Unit-only checks additionally close/reopen the SQLite database, reject expired/stale leases and ensure late extraction cannot resurrect deleted records or overwrite manual edits. Image tests fully decode valid files and reject truncated, mismatched, oversized and over-pixel-limit inputs.

Not verified: real OpenAI service access/output quality, Supabase/RLS, cross-device access, cloud hosting, semantic retrieval, full formal evaluation, user study or actual human teammate review. No score or target from the final specification is claimed as achieved by the local test counts.

Reproduce with README commands. Reports under `coverage/` and `playwright-report/` are local generated outputs; evidence PNGs under `docs/evidence/` are included in version control. Test data is synthetic and isolated from `.data/`.

## Clean handoff check — 3 November 2026

Copied only publishable source/documentation into a new temporary directory with no `node_modules`, build output, local records or `.env.local`. Used Node 24.22.1 and pnpm 11.25.0 on the same macOS host. Dependencies were installed from the frozen lockfile using pnpm's package cache; this is a clean project installation, not a second person's machine or an empty package-cache test.

The first install failed with `ERR_PNPM_IGNORED_BUILDS` for esbuild 0.28.2. Added a project `allowBuilds` entry for esbuild only, then repeated with another fresh source copy. The frozen install succeeded, seeding created seven labeled samples, typecheck passed, all 60 unit tests and 6 browser scenarios passed, and the production build succeeded. Library coverage remained 96.89% lines and 89.62% branches. The new browser-test launcher used Node directly and the OS temporary directory, without `run.sh`.

Windows execution, independent teammate installation, human review and live model/cloud integration remain unverified. README and `docs/TEAMMATE_HANDOFF.md` give the teammate a reproducible check and a results template.
