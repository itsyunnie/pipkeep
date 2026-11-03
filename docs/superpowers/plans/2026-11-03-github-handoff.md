# GitHub Handoff Implementation Plan

> For agentic workers: execute the user-authorized handoff in this session, with independent review. No new product scope is introduced.

**Goal:** Publish the current Alpha in a private project repository and enable a teammate to install, test and review it.

**Architecture:** Preserve the local Alpha. Pin the existing toolchain, make the browser-test launcher portable, and document first-run and authentic contribution evidence.

**Tech Stack:** Existing Next.js/TypeScript/pnpm project, GitHub and Playwright.

**Spec:** ../specs/2026-11-02-alpha-design.md; user request on 3 November to create a repository and handle the teammate's code/setup/collaboration request.

## Global constraints

- Publish only tracked project files; exclude keys and personal local data.
- Keep the repository private; give the supplied teammate write access, not administration.
- Preserve existing implementation history and keep human review pending.
- Do not claim Windows, live AI or cloud validation that has not happened.

## Review focus

- Clean checkout without bundled dependencies must install from the lockfile.
- Another computer must not need this machine's launcher or absolute paths.
- Missing model credentials must still permit manual use.
- Browser-test data must stay separate from the demo library.
- GitHub invitation status must be distinguished from accepted access.

### Tasks

- [x] Audit README, tracked files, tool versions and GitHub availability.
- [x] Update README, package.json, .nvmrc, pnpm-workspace.yaml and playwright.config.ts; add teammate guide and PR template.
- [x] Verify a clean source copy: frozen install, seed, typecheck, unit/browser tests and production build. Same macOS host; Windows and teammate testing remain pending.
- [x] Commit the actual changes, create the private repository and push history to main: https://github.com/itsyunnie/pipkeep. Remote verification confirmed private visibility and main as the default branch.
- [x] Invite the user-supplied teammate with write access and verify repository/access status. Invitation to yuxuanx-rain was pending acceptance at verification; no accepted access or human review is claimed.
- [x] Prepare the repository README and teammate guide for handoff; final response includes the repository link and the remaining human actions.
