# Architecture overview

FoundNearBy helps a local business owner be found and trusted online. The owner's
own record (the **canonical profile**) is the source of truth; Google and other
platforms are **channels** that mirror it. Nothing reaches a channel without the
owner's approval, and the product never claims a change is live until it has
read it back.

## The system in one picture

```mermaid
flowchart LR
  subgraph Browser
    UI[Owner on phone or desktop]
  end

  subgraph WebApp["Next.js app (docker: web)"]
    Pages["src/app pages<br/>(thin, Server Components)"]
    Views["src/components<br/>(UI; client only at leaves)"]
    Actions["Server Actions<br/>src/server/**/actions.ts"]
    Domain["Domain logic<br/>src/server/**"]
  end

  subgraph Worker["Worker (docker: worker)"]
    BW["BullMQ workers per lane"]
    Poll["Slow Postgres poll<br/>(safety net)"]
    Handlers["Job handlers<br/>src/server/jobs/handlers.ts"]
  end

  PG[(PostgreSQL<br/>source of truth)]
  RD[(Redis<br/>job wake-ups only)]
  GBP["Google Business Profile<br/>via Provider Adapter<br/>local · sandbox · google"]

  UI --> Pages --> Views
  Views --> Actions --> Domain
  Pages --> Domain
  Domain --> PG
  Domain -- "enqueue (row first)" --> PG
  Domain -- "wake-up (best effort)" --> RD
  RD --> BW --> Handlers
  Poll --> Handlers
  Handlers --> PG
  Handlers --> GBP
  Domain --> GBP
```

Read it as: the web app handles requests and keeps them fast. Anything slow or
flaky (talking to Google, scoring a website, later generating a site) becomes a
**job** stored in Postgres. A **worker** process picks jobs up, using Redis only
as a doorbell. Details: [modules/background-jobs.md](./modules/background-jobs.md).

## Layers and where code lives

| Layer | Folder | Rules |
| --- | --- | --- |
| Routes | `src/app/` | `page.tsx` and `layout.tsx` are **Server Components** and thin: compose UI, call server modules. Never `"use client"` here |
| UI | `src/components/` | Server by default. `"use client"` only on the deepest leaf that needs hooks, events or browser APIs. shadcn primitives live in `components/ui/` |
| Domain | `src/server/<feature>/` | Business rules, queries, mutations, server actions, jobs. No React. Every mutation re-checks session, role and tenant on the server |
| Infrastructure | `src/lib/` | Prisma client, Redis connections, encryption helper. Shared plumbing only |
| Entry points | `src/auth.ts`, `scripts/worker.ts` | Auth.js config; the worker process |
| Tests | `__tests__/` | Never next to source. See [testing.md](./testing.md) |

Feature folders under `src/server/`: `auth`, `business`, `audit`, `actions`,
`automation`, `attention`, `health`, `channels/gbp`, `dashboard`, `optimization`,
`jobs`, `admin`,
`support`, `reputation`. Owner chrome is a leading competitor-shaped (Home / Automation /
Reviews / Business / Account) with multi-business via
`lp_active_business` — see [ADR 0010](./decisions/0010-nav-and-multi-business.md).

## How a request flows (worked example: owner approves a change)

1. The owner taps **Approve and send** on `/actions/[id]`. The form posts to the
   server action `approveActionAction` (`src/server/actions/actions.ts`).
2. The action reads the **session on the server** (identity is never taken from
   the form), loads the workspace, and checks the action belongs to that
   business. It validates the edited value, freezes it as `approvedPayload`,
   moves the action `AWAITING_APPROVAL → APPROVED`, and enqueues a `gbp.apply`
   job. Both writes use the database; the browser is redirected immediately.
3. `kickJobs()` runs quick jobs right after the response (via `after()`), and a
   Redis wake-up tells the worker. Whichever gets there first claims the job
   atomically; the other finds nothing to do.
4. `handleGbpApply` claims the action (`APPROVED → RUNNING`), sends only the
   frozen value through the `GbpProvider`, marks it `SUBMITTED`, then **reads the
   listing back** and marks it `VERIFIED` only if Google now shows the value.
5. The page shows honest wording the whole time: *Needs your approval →
   Approved, waiting to run → Sending… → Sent, confirming → Confirmed*.

Full detail: [modules/action-spine.md](./modules/action-spine.md).

Review replies use the **same spine**, with an extra agent step before approval:
`Check reviews` → Reputation Agent draft (OpenRouter) → owner approve →
`replyToReview` → verify. Architecture, agent, and sequence diagrams:
[modules/llm-and-agents.md](./modules/llm-and-agents.md#architecture-where-code-lives).

## Rules that are never broken

These are enforced by lint, tests, review and `.cursor/rules/`.

1. **Server authority.** Authorize every mutation on the server using the
   session, role and tenant membership. UI visibility is not authorization.
2. **Thin routes, deep client leaves.** Pages and layouts stay Server Components.
3. **One lookup per request.** Per-request data (session, workspace) is read once
   through a `React.cache()` function (`getSessionUser`, `getWorkspace`) and
   shared. Do not call `auth()` or repeat the same Prisma query in several
   components.
4. **No N+1, no waterfalls.** Parent and children in one nested `select`;
   independent reads in `Promise.all` after authorization; bound every list.
5. **Validate at the boundary** with Zod and fail explicitly. No empty `catch`.
6. **Secrets stay server-side and out of logs.** Refresh tokens are encrypted at
   rest (AES-256-GCM, `src/lib/secret-box.ts`). Log `error.name`, never payloads.
7. **Errors: crash vs soft-fail.** Unexpected throws → App Router `error.tsx` /
   `global-error.tsx` (and leaf `catchError` where a Suspense tile must not blank
   the page). Expected channel soft-fails → return values +
   `logExpectedFailure` (`console.warn`), never `console.error` (that trips the
   Next overlay). See [ADR 0023](./decisions/0023-error-boundaries-and-soft-fails.md).
8. **Provider Adapter for Google.** Product code knows `GbpProvider` and domain
   types only. Moving from the sandbox to real Google is an env change, no code
   change ([ADR 0001](./decisions/0001-gbp-provider-adapter.md)).
9. **Honest status.** *Draft*, *submitted*, *published*, *verified* are different
   things. Test-backend data is always labelled as test data.
10. **Owner approval before channel writes**, with an idempotency key. AI
    suggestions stay drafts until approved.
11. **Role redirects must terminate.** Unknown or missing role means the
    least-privileged role (`parseRole`); a guard's fallback route must be allowed
    for that role.
12. **Quality gates before done:** `npm run lint`, `npm run typecheck`,
    `npm test`, plus a real check of the affected flow (not only the linter).
13. **At-least-once jobs, fenced state.** A job's handler may run more than once,
    so handlers are idempotent; every job state write carries the claim
    generation so a worker that lost its lease cannot change the job
    ([ADR 0006](./decisions/0006-job-system-hardening.md)).
14. **Docs are part of done** ([README](./README.md#how-these-docs-stay-current)).

## Tenancy

A **tenant** is an `Organization`. Users belong to organizations through
`OrganizationMember`; businesses, locations, services, audits, recommendations
and actions hang off the organization's businesses. The tenant boundary is
always applied in the query (`members: { some: { userId } }`), never by trusting
an id sent from the browser. Details: [data-model.md](./data-model.md).

## Route map

| Route | Who | What |
| --- | --- | --- |
| `/` | public | Marketing site (hero, how it works, FAQ) |
| `/login` | public | Google sign-in |
| `/onboarding`, `/connect-google` | signed in | Focused flows (no tab bar): manual wizard, Google import |
| `/dashboard` | owner | Home launcher: hero + scores, Needs you, product-feature grid, insight rail. See [app-shell-and-ui](./modules/app-shell-and-ui.md#home-dashboard-app-launcher-layout) |
| `/activity` | owner | Chronological actions (last 24h + earlier); top-bar bell target; visiting clears the unseen badge |
| `/tools` | owner | Utility shelf hub (Visibility audit live; other checks Soon) |
| `/tools/*` | owner | Product feature outlets (Actions, Pilot, posts, business…) opened from Home; `/tools/audit` also from Tools |
| `/business` | owner | Canonical profile (redirects to `/tools/business`) |
| `/audit`, `/audit/[auditId]` | owner | Visibility audit (redirects / reports under `/tools/audit`) |
| `/actions`, `/actions/[actionId]` | owner | Action detail (`/actions/[id]`); list redirects to `/tools/actions` |
| `/account` | signed in | Account and Google connection (disconnect) |
| `/account/templates` | owner | Reply templates CRUD for review approve picker |
| `/media` | owner | Draft Google photo (when `media` capability supported) |
| `/admin` | admin | Internal overview |
| `/admin/jobs` | admin | Queue health, failed jobs, manual retry |
| `/api/auth/[...nextauth]` | public | Auth.js handlers |
| `/api/gbp/oauth/callback` | signed in | Google consent redirect target |
| `/api/jobs/run` | scheduler | Safety-net job sweep + due review-sync fan-out, `Authorization: Bearer $CRON_SECRET`; 404 when unset |
| `/r/[token]` | guest | Review-request short link → Google write-a-review (click counted) |
| `/c/[token]` | guest | Enquiry page (call / WhatsApp / form); noindex |
| `/c/[token]/wa` | guest | Count WhatsApp interest then 302 to `wa.me` (never a lead) |
| `/tools/enquiries` | owner | Enquiry link on/off, QR/share, lead inbox |

Guests hitting a private route are redirected to `/login`; the smoke suite
checks this ([testing.md](./testing.md)).

## Glossary

| Term | Meaning |
| --- | --- |
| Canonical profile | The owner's own record of the business (name, category, services, contact). Source of truth |
| Channel | An external place the business appears (Google, website, directories). `ChannelProfile` records one |
| Provider | A backend that serves a channel. For Google: `local`, `sandbox`, `google` |
| Recommendation | A detected opportunity with evidence ("your Google phone differs") |
| Action | One executable change the owner approves |
| Approval spine | The path recommendation → action → approval → job → verify |
| Job | A unit of background work stored in the `Job` table |
| Lane | A group of job types with its own concurrency and timeout (`quick`, `heavy`) |
| Evidence level | Where a fact came from: `CANONICAL`, `PUBLIC`, `CONNECTED`, `UNAVAILABLE` | 
