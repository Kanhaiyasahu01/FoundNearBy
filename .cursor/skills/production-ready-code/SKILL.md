---
name: production-ready-code
description: Enforce FoundNearBy production principles — trusted route entrypoints, deep client leaves, thin routes, domain-layer logic, authz/validation, quality gates. Use when writing, refactoring, or reviewing app code, or when the user asks for production-ready structure.
---

# Production-ready code

Follow `.cursor/rules/README.md` — principles **and** stack recipes (`production-coding-standards`, `react-client-server`, `backend-mvc`, etc.).

## Must do

1. Keep `page.tsx` / `layout.tsx` as **Server Components** — never `"use client"` on them.
2. Put `"use client"` only on the **deepest** interactive leaf in `src/components/`.
3. Move domain logic and Server Actions to `src/server/<feature>/` (MVC Service); Prisma only via `src/lib/prisma.ts` (Model).
4. Keep pages as composition + Suspense only (MVC Controller stays thin).
5. Authorize and validate on the server.
6. Run `npm run lint`, `npm run typecheck`, and `npm test` before finishing. Add/update Jest tests for new domain behaviour in the root `__tests__/` tree (`unit/` mirrors `src/`; see `quality-gates.mdc`).
7. Dedupe per-request reads with `React.cache()`; keep the shell static and suspend only data leaves; no waterfalls / N+1 (see `performance-optimized-code` skill).
8. Verify the real flow: hit the routes, read the dev log for 500s / repeated requests, and state how many DB queries each route makes.
9. Make role guards loop-safe (fallback route must be allowed for that role; unknown role → least privilege).
10. Document exports in `src/server/` / `src/lib/` / `src/auth.ts` with a short JSDoc (why/constraints). Comment non-obvious UI behaviour; skip noise that restates the code.
11. Build **mobile-first, app-like** UI per `.cursor/rules/mobile-first-app-ux.mdc`; screenshot the phone viewport before finishing.

## Restructure pattern

```text
page.tsx (server, thin Controller)
  └── FeatureView (server)
        └── <form action={serverAction}>
              └── SubmitButton ("use client" leaf)
```

## Review labels

- **Critical** — client page/layout, secrets in client, missing authz
- **Suggestion** — logic stuck in page, oversized client island
- **Nice to have** — naming/polish
