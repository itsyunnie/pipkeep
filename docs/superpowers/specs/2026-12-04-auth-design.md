# Pipkeep sign-in integration

Implements the approved Technical Specification and issues #25/#26 on top of #36. Yiyun owns this change; request Yuxuan's review before merging.

Email/password sign-up, sign-in and sign-out use Supabase Auth. The server verifies the user with `getUser()` before any library API operation, and the Postgres client carries that user's session and the publishable key. The secret key is reserved for explicit integration-test setup, never application requests. A signed-out page redirects to `/login`; APIs return 401. Missing cloud configuration fails closed on Vercel. Local mode keeps the existing single-user SQLite demo.

Use the official SSR cookie adapter with HttpOnly, SameSite=Lax cookies, refresh them in a Next.js proxy, and disable shared caching on authenticated responses. Auth forms use the existing plum/paper styles, visible labels, password-manager autocomplete and 390px layouts. Keep generic credential errors; sign-up without an immediate session explains email confirmation rather than claiming success into the library. Auth changes reject foreign origins.

Cloud screenshots remain disabled in this PR and are added separately in #28. No existing database migration is rerun. Real account/browser validation waits for project access; offline tests are explicitly labeled as mocks.

References: [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), installed Next.js cookies/proxy guides.
