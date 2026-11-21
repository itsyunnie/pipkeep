# Pipkeep local Alpha design

User-authorized scope (2026-11-02): build from scratch a locally runnable MVP and the Alpha assignment evidence, backlog and report. The user explicitly requests autonomous completion. The prior approved Technical Specification remains the full-project target: https://docs.google.com/document/d/1Lwa9Z8ehxtWB-eFZESdlqLtD6viDHfQjnkBUuMYIPRY

## Outcome
A student can save a recommendation note or screenshot, preserve its original, enter/edit supported fields, search stored content, reopen its source and delete it. Records survive browser reload and server restart. Empty states, failures and unfinished integrations are explicit. A real Notion board tracks remaining work. The 1–2 page Alpha report uses actual screenshots and actual AI development observations.

## Alpha architecture and deliberate differences
Next.js App Router + React + TypeScript; Node SQLite and private local source files. Local-only service binds 127.0.0.1; no sign-in, account sync or public deployment is claimed. This replaces Supabase only for the Alpha persistence adapter; cloud migration remains tracked. Plain CSS uses semantic tokens instead of adding Tailwind to a small app. OpenAI SDK + Zod optionally extract screenshots/notes when a key exists. No key means manual capture, not mock AI. Local search is deterministic normalized keyword ranking with close/partial/no-result states, not embedding search. One application and a small data module keep the two-person maintenance scope small.

## UX
Desktop: narrow plum sidebar, a calm off-white library, prominent search and Add recommendation button, source-oriented cards and a detail panel. Mobile: compact header, full-width search, stacked cards and full-screen accessible dialog. Brand colors: paper #F7F7FB, white #FFFFFF, ink #282335, plum #56458C, lavender #EDE8F6, leaf #E6EDCE. System Avenir Next/Trebuchet stack avoids network font dependencies. No decorative dashboard statistics or marketing hero. The product centers people, remembered reasons and original notes.

Create uses note or JPG/PNG ≤10 MB, saves first, then opens the record for optional AI extraction or manual fields. Editing never changes the source. Search covers title, sender, location, category, reason and original note, strips common query stopwords and clearly labels partial keyword matches. Category filters restrict. Incomplete unorganized captures are visible in Inbox; empty search with incomplete candidates reports incomplete search rather than confident no-match.

## API contract
GET /api/config returns AppConfig from lib/types.ts.
GET /api/recommendations returns {items: Recommendation[]} (optional category).
POST /api/recommendations accepts FormData(capture_id,note,image?) or JSON {capture_id,note,fields?}; returns 201 {record}. Repeated capture_id returns existing record.
GET /api/recommendations/:id returns {record}.
PATCH /api/recommendations/:id accepts {revision,fields}; requires a nonempty item; returns {record}. Manual confirmation makes its fields searchable; before that, a plain note is searched on its original text only.
DELETE /api/recommendations/:id returns 204, including already-absent IDs.
GET /api/recommendations/:id/source streams the original image; private local path never returned.
POST /api/recommendations/:id/process accepts {revision}; optional real OpenAI extraction; 503 if unconfigured, retaining source. Returns {record,candidates?}. Multiple/negative candidates require manual confirmation.
POST /api/search accepts {query,category?}, returns SearchResponse.
All failures use {error:{code,message,retryable}}. 400 invalid; 404 missing; 409 stale/busy; 413 too large; 415 invalid image; 503 integration unavailable; 504 timeout. Mutations reject foreign Origin/Host. No source contents or API keys in logs.

## Acceptance
1. Note and screenshot persist across reopen/restart; edit does not alter source.
2. Repeated capture is idempotent; distinct capture IDs remain separate.
3. Invalid/oversized inputs rejected; stale revision fails, preserving latest data.
4. Search returns actual IDs/sources, supports case/diacritics, partial matches and no-answer.
5. Deletion removes browse/search/source; late processing cannot resurrect it.
6. Missing/failed model integration retains saved input and offers manual continuation.
7. Desktop/mobile and keyboard capture→edit→search→source→delete flow work.

No measured model quality, semantic retrieval, production authorization, final user study or human PR review is claimed by this Alpha.
