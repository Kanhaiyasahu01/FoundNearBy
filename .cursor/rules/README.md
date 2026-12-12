# Cursor rules

Two complementary sets:

1. **Principles** — durable intent (boundaries, trust, quality) without tying agents to one blog recipe.
2. **Stack recipes** — how those principles look in *this* repo (Next.js, React Server/Client, Prisma, MVC mapping, mobile shell).

Agents should follow **both**. If a stack recipe and a principle ever seem to disagree, prefer the stricter boundary (server authz, thin pages, no secrets in client).

## Principles

| Rule | When |
| --- | --- |
| [`stack-currency.mdc`](./stack-currency.mdc) | Always — trust manifests + current official docs |
| [`module-architecture.mdc`](./module-architecture.mdc) | Always — thin entrypoints, ownership, Open/Closed |
| [`trust-boundaries.mdc`](./trust-boundaries.mdc) | Always — trusted vs untrusted surfaces |
| [`security-and-side-effects.mdc`](./security-and-side-effects.mdc) | Always — authz, secrets, money/status, approvals |
| [`rendering-and-freshness.mdc`](./rendering-and-freshness.mdc) | App/UI — composition, suspense, cache honesty |
| [`ui-structure.mdc`](./ui-structure.mdc) | App/UI — phone-first shell, a11y (principle form) |
| [`observability.mdc`](./observability.mdc) | Domain/infra — structured events |
| [`quality-gates.mdc`](./quality-gates.mdc) | Always — lint/type/tests, verify the flow |
| [`docs-and-doneness.mdc`](./docs-and-doneness.mdc) | Always — short design/progress; done = verified |
| [`documentation-upkeep.mdc`](./documentation-upkeep.mdc) | Always — update `docs/` (module doc, ADRs) after every task or phase |
| [`performance-and-ops.mdc`](./performance-and-ops.mdc) | Always — thin sync path; jobs, quotas, graceful degrade |
| [`query-and-ui-performance.mdc`](./query-and-ui-performance.mdc) | Always — N+1/waterfalls, indexes, payloads, timeouts |
| [`web-vitals-and-frontend.mdc`](./web-vitals-and-frontend.mdc) | Always — LCP/CLS/INP, JS budget, images/fonts, streaming |
| [`data-integrity.mdc`](./data-integrity.mdc) | Schema/domain — tenant scope, additive schema |
| [`gbp-provider-adapter.mdc`](./gbp-provider-adapter.mdc) | Always — any GBP / GBP Sandbox work goes through the Provider Adapter; swap by env only |
| [`local-intel-provider-adapter.mdc`](./local-intel-provider-adapter.mdc) | Always — rank, heat map, competitor, AI-visibility, volume, audit, messaging and citations live in the `local-intel` module behind provider ports; swap by env only; liftable into another app |

## Stack recipes (this repo)

| Rule | When |
| --- | --- |
| [`tech-stack.mdc`](./tech-stack.mdc) | Always — declared stack table |
| [`production-coding-standards.mdc`](./production-coding-standards.mdc) | Always — hard FoundNearBy production checklist |
| [`nextjs-react-patterns.mdc`](./nextjs-react-patterns.mdc) | `src/**` — App Router patterns |
| [`react-client-server.mdc`](./react-client-server.mdc) | `src/**` — Server vs Client Components |
| [`backend-mvc.mdc`](./backend-mvc.mdc) | App/server/lib/prisma — Controller / Service / Model |
| [`typescript-data-auth.mdc`](./typescript-data-auth.mdc) | TS + Prisma — types, auth, actions |
| [`mobile-first-app-ux.mdc`](./mobile-first-app-ux.mdc) | Always (UI) — tabs, sidebar, thumb zone, shadcn shell |

**Tests:** Jest (`npm test` / `npm run test:watch` / `npm run test:coverage`). Config: `jest.config.ts`. Prefer `*.test.ts` next to domain modules under `src/server/`.


Skills: `.cursor/skills/production-ready-code/SKILL.md`, `.cursor/skills/performance-optimized-code/SKILL.md`.
