# FoundNearBy engineering docs

Start here. These docs describe the system **as built**. They are written for a
new teammate on day one and are kept current after every task (see
[How these docs stay current](#how-these-docs-stay-current)).

These files describe what is **actually in the code today**.

## Reading order for a new teammate

| Day | Read | Why |
| --- | --- | --- |
| 1 | [getting-started.md](./getting-started.md) | Run the app, the worker, Redis and the tests on your machine |
| 1 | [architecture.md](./architecture.md) | The layers, how one request flows, the rules that are never broken |
| 2 | [data-model.md](./data-model.md) | Every table and why it exists |
| 2 | Module docs below, in order | One doc per feature area |
| 3 | [decisions/](./decisions/README.md) | *Why* things are the way they are (read before proposing a change) |
| Before deploy | [operations.md](./operations.md) | Containers, env, runbook, what to watch |

## Module docs (what each part does and how it works)

| Module | Doc | One line |
| --- | --- | --- |
| Auth and roles | [modules/auth-and-roles.md](./modules/auth-and-roles.md) | Google sign-in, database sessions, OWNER / AGENCY / ADMIN, guards |
| Reviewer demo | [modules/demo.md](./modules/demo.md) | One-click sample business that never reaches Google |
| Billing | [modules/billing.md](./modules/billing.md) | Paywall and checkout (Razorpay or Stripe, test mode) |
| Posters and videos | [modules/promo.md](./modules/promo.md) | Shareable poster and video from a review |
- [Website builder](modules/sites.md)
| Onboarding and profile | [modules/onboarding-and-profile.md](./modules/onboarding-and-profile.md) | The canonical business profile, the manual wizard and Google import |
| Google Business Profile channel | [modules/gbp-channel.md](./modules/gbp-channel.md) | The Provider Adapter: local replica, sandbox, real Google, swap by env |
| Visibility audit | [modules/audit.md](./modules/audit.md) | The free, review-only score and its methodology |
| Action spine | [modules/action-spine.md](./modules/action-spine.md) | Recommendations, owner approval, honest statuses, GBP writes |
| Background jobs | [modules/background-jobs.md](./modules/background-jobs.md) | Postgres queue, lanes, worker process, Redis wake-ups |
| LLM and agents | [modules/llm-and-agents.md](./modules/llm-and-agents.md) | OpenRouter gateway; Reputation + GBP Agent drafts; owner approval |
| GBP insights | [modules/gbp-insights.md](./modules/gbp-insights.md) | Performance metrics card on the home dashboard; search keywords card on Reports |
| Booking and ordering links | [modules/place-actions.md](./modules/place-actions.md) | Place Actions API: the link types Google offers a listing, add a link through approval, read back |
| Weekly update and monthly report | [modules/owner-updates.md](./modules/owner-updates.md) | Update emails for owners who do not open the app: windows, content, drawing, in-app preview (sending not built yet) |
| Local Visibility Score | [modules/optimization-score.md](./modules/optimization-score.md) | Home hero score, Today tasks, scan in the worker, numbers vs previous period |
| App shell and UI | [modules/app-shell-and-ui.md](./modules/app-shell-and-ui.md) | Route groups, mobile-first shell, Next 16 Cache Components notes |
| Attention, health, templates | [modules/attention-and-health.md](./modules/attention-and-health.md) | Home Needs-you feed, profile health score, reply templates |
| Pilot + media | [modules/pilot-and-media.md](./modules/pilot-and-media.md) | Daily Pilot cadence; photo uploads via Provider Adapter mocks → Google; recurring posts + content calendar |
| Reports | [modules/reports.md](./modules/reports.md) | What FoundNearBy did (7/30 days): confirmed vs sent, autopilot vs owner, listing activity |
| Enquiry capture | [modules/enquiries.md](./modules/enquiries.md) | Public `/c/{token}` page, WhatsApp click counts, form leads, owner inbox |
| Local Intelligence | [modules/local-intel.md](./modules/local-intel.md) | Heat map, competitors, AI visibility behind provider ports; slice 1 (pure core and the import wall) built |

Cross-cutting: [testing.md](./testing.md), [operations.md](./operations.md).

## Decisions (ADRs)

Each significant choice has a short record: context, options, decision,
consequences, and when to revisit. See [decisions/README.md](./decisions/README.md).

## How these docs stay current

This is a team rule, also enforced for AI agents through
`.cursor/rules/documentation-upkeep.mdc`. After **every** completed task, and
again at the end of each phase (for example "onboarding", "action spine"):

1. Update the module doc(s) for every area you touched (behaviour, files,
   failure modes, how to test it).
2. Write an ADR in `decisions/` when you chose between real alternatives
   (a library, a data shape, a boundary, a trade-off you would want explained).
3. Update [data-model.md](./data-model.md) after any schema migration.
4. Update the env tables in [getting-started.md](./getting-started.md) and
   `.env.example` after any new env var.
5. Update [testing.md](./testing.md) when you add a suite or a new way to run
   one.

A change is not done until its docs match the code. Prefer editing an existing
doc over adding a new one; keep each doc short enough to read in ten minutes.

## Doc conventions

- Describe behaviour and *why*, not a line-by-line tour of the code.
- Link to files with relative paths (`src/server/jobs/runner.ts`) so a reader can
  jump straight in.
- Use the product's status words honestly: *draft*, *submitted*, *published*,
  *verified* mean different things (see [action-spine.md](./modules/action-spine.md)).
- Diagrams are Mermaid, so they render on GitHub and in the editor and diff as text.
