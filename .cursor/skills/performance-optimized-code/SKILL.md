---
name: performance-optimized-code
description: Enforce industry-standard performance for FoundNearBy — Core Web Vitals, no N+1/waterfalls, lean Prisma selects, small client JS, image/font discipline, timeouts, jobs for heavy work. Use when writing or reviewing loaders, queries, pages, lists, media, or when the user asks for performance / speed / optimization / Web Vitals.
---

# Performance-optimized code

Follow:

- `.cursor/rules/query-and-ui-performance.mdc` (data / request)
- `.cursor/rules/web-vitals-and-frontend.mdc` (CWV / JS / assets)
- `.cursor/rules/rendering-and-freshness.mdc` (Suspense / cache)
- `.cursor/rules/performance-and-ops.mdc` (jobs / quotas / degrade)

## Must do (checklist)

### Data
1. **No N+1** — nested `select` / one round-trip; never query in a loop.
2. **No waterfalls** — `Promise.all` after authz for independents.
3. **Lean selects** — only fields used; narrow DTOs to UI.
4. **Bounded lists** — `take` + `orderBy`; paginate; filter in DB.
5. **Indexes for real paths** — tenant/FK/time you actually query.
6. **No long transactions around I/O** — commit DB work; then call external APIs/jobs.
7. **One shared loader** — session/workspace via `React.cache()`.
8. **Timeouts + idempotent retries** on outbound calls.

### UI / CWV
9. **Fast shell** — chrome outside Suspense; data leaf + matching skeleton.
10. **Tiny client JS** — deepest `"use client"` leaves; dynamic-import heavy widgets.
11. **Stable layout (CLS)** — reserved image/avatar space; no post-load content shove.
12. **Images/fonts** — sized images; few font weights; no huge media in Postgres.
13. **Defer third parties** — analytics/chat/maps not on the critical path.
14. **Secondary data deferred** — own Suspense boundary; don't block LCP content.

### Ops
15. **Heavy work in jobs** — audits, crawls, connectors, LLM off the click path.
16. **Graceful degrade** — one bad channel must not 500 the whole page.
17. **Verify** — report DB round-trips; watch repeated queries; phone-width feel.

## Anti-patterns (refuse / rewrite)

```ts
// ❌ N+1
for (const b of businesses) {
  b.services = await prisma.service.findMany({ where: { businessId: b.id } });
}

// ✅ One round-trip
await prisma.business.findMany({
  where: { organizationId },
  take: 50,
  orderBy: { createdAt: "desc" },
  select: { id: true, name: true, services: { select: { id: true, name: true } } },
});
```

```ts
// ❌ Waterfall + fat include
const a = await loadA();
const b = await loadB();
await prisma.business.findFirst({ include: { /* everything */ } });

// ✅ Parallel + select
const [a, b] = await Promise.all([loadA(), loadB()]);
```

```tsx
// ❌ Client page / blocking secondary
"use client";
export default function Page() { /* fetches + huge UI */ }

// ✅ Server page, streamed leaf, tiny client island
export default function Page() {
  return (
    <Shell>
      <Suspense fallback={<PrimarySkeleton />}>
        <PrimaryData />
      </Suspense>
      <Suspense fallback={<SecondarySkeleton />}>
        <SecondaryData />
      </Suspense>
    </Shell>
  );
}
```

## Review labels

- **Critical** — N+1, unbounded lists, client `page`/`layout`, private data on shared cache, third-party on critical path, transaction held across external I/O
- **Suggestion** — over-fetch, waterfall, fat props, missing image sizes, secondary data blocking LCP, missing timeout
- **Nice to have** — micro-optimizations once round-trips and JS budget are already healthy
