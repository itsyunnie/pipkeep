# Pipkeep agent handoff

Read README.md, docs/superpowers/specs/2026-11-02-alpha-design.md and the implementation plan before changes.

## Scope
- Local Alpha for CS146S: actual durable source capture, manual organization, CRUD, keyword retrieval, responsive UI and truthful evidence.
- Optional Claude extraction (Anthropic SDK) is a separate integration, disabled without a key. Never fabricate model results or live validation.
- Supabase authentication/RLS/storage, vector search, cloud deployment and formal evaluation remain backlog work.

## Invariants
- Persist the original note/image before extraction. Originals cannot be edited; fields can.
- Missing/unsupported fields are null. Multiple/negative/unclear model candidates require explicit review.
- Return existing records and original sources, never generated restaurant answers.
- Preserve separate recommendations; only deduplicate a repeated capture_id.
- Require revision for edits/processing. Expired/stale/deleted work cannot overwrite newer edits.
- Local data is private to the machine, not a production multi-user service. Bind to loopback and reject cross-origin mutations.
- Sample content must be labeled synthetic. Never misrepresent tests, human contributions or account integration.

## Commands and handoff
Use pnpm typecheck, pnpm test:coverage, pnpm test:e2e, pnpm build and pnpm eval:search. See README for setup.
Report changed files, actual test results, unresolved assumptions and any failed experiments. Log meaningful prompts/revisions in docs/ai-development-log.md. Humans still review work before submission.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
