<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## FoundNearBy coding guidance

- **Docs (always):** engineering docs live in `docs/` (start at `docs/README.md`). After every task or phase update the matching module doc, and add a decision record for hard-to-reverse choices. Rule: `.cursor/rules/documentation-upkeep.mdc`
- Full index: `.cursor/rules/README.md` (principles **and** stack recipes)
- Always-on stack checklist: `.cursor/rules/production-coding-standards.mdc`
- Next.js / React: `.cursor/rules/nextjs-react-patterns.mdc`, `.cursor/rules/react-client-server.mdc`
- Backend MVC: `.cursor/rules/backend-mvc.mdc`
- TypeScript / Prisma / Auth: `.cursor/rules/typescript-data-auth.mdc`
- **GBP / GBP Sandbox (always):** `.cursor/rules/gbp-provider-adapter.mdc` — Provider Adapter only; real Google must replace the sandbox by env change alone
- **Local Intelligence (always, for rank / heat map / competitor / AI visibility / search volume / free audit / review-request sending / citations):** `.cursor/rules/local-intel-provider-adapter.mdc` — one module `src/server/local-intel/` behind provider ports, no FoundNearBy imports inside it, swap vendors by env only. See ADR 0043
- **Tests:** all tests live in the root `__tests__/` tree (`unit/` mirrors `src/`, `integration/`, `smoke/`, `helpers/`) — never next to source. Scripts: `npm test`, `npm run test:smoke` (needs `SMOKE_BASE_URL`), `npm run test:ci`. Details: `.cursor/rules/quality-gates.mdc`
- Mobile-first UX: `.cursor/rules/mobile-first-app-ux.mdc`
- Tech stack table: `.cursor/rules/tech-stack.mdc`
- Performance: `.cursor/rules/query-and-ui-performance.mdc`, `.cursor/rules/web-vitals-and-frontend.mdc`, `.cursor/rules/performance-and-ops.mdc`
- On-demand skills: `.cursor/skills/production-ready-code/SKILL.md`, `.cursor/skills/performance-optimized-code/SKILL.md`

**Hard rule:** never `"use client"` on `page.tsx` / `layout.tsx`. Client only at deepest leaves under `src/components/`. Pages stay thin; domain logic in `src/server/`.
