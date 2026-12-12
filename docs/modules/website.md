# Website (Phase 2: FoundNearBy's side)

**Purpose:** notice that a business has no website, suggest building one, let the owner approve, and track the result.
The website itself is built by an external builder (external website builder) behind a `WebsiteBuilderProvider` adapter;
**FoundNearBy builds nothing**. Plan: plan-website-builder. Decision:

**Code:** `src/server/website/`, `src/components/website/`, `src/components/automation/website-suggestions-card.tsx`, route
`/tools/website`. Tests: `__tests__/unit/server/website/`, `__tests__/integration/db/website-flow.test.ts`.

## State (2026-11-27)

Slices **A1 to A9 are built** (FoundNearBy only). **No builder is connected** (slices B1 to B5 are not started), so an
approved build ends, honestly, as `FAILED` with "The website builder is not connected yet. Nothing was built." The site is
never marked building or live, and nothing is ever claimed done.

## What exists

| Piece | Where | Notes |
| --- | --- | --- |
| Action type `WEBSITE_GENERATE`, channel `WEBSITE` | `prisma/schema.prisma`, migration `20261127100000_website_foundation` | Additive. Also `WebsiteSite` (one per business) and `Business.websiteSuggestions` |
| The rule: should the agent suggest it now? | `proposal-model.ts` (`decideWebsiteProposal`) | Pure, table-driven tests. Off switch, no site, no website on the listing or the profile, nothing open, 30-day rest after "not now", 90 after an approval, the wait (2, 3 or 5 days, default 3), the Google work settled (grace of 4 days), fewer than 10 items waiting |
| Reading the rule's inputs | `proposal-load.ts` | Test-tool runs are left out of the open, refused and approved checks |
| Settings | `settings-model.ts`, Automation card "Website suggestions" | On by default; the suggestion still waits for the owner |
| The proposal | `propose.ts` | Idempotent key `website:generate:<businessId>`; refused or failed ones are reopened; no Google target, no Google gate |
| Approval | `approve.ts`, branches in `actions/actions.ts` | **Before** the Google verification gate (a website is not a Google feature, ADR 0032). Freezes the request and the owner's note, queues the job. Retry runs the website job and never the profile apply job |
| Jobs | `jobs.ts`, `schedule.ts` | `website.propose` (quick lane, queued by `pilot.daily`), `website.build.apply` (**heavy** lane, only the worker runs it) |
| The details the builder reads | `context-model.ts`, `context.ts` | A strict, versioned package: name, category, address, public phone and WhatsApp, hours, services, brand tone, the owner's own photos. **Never** reviews, Google tokens or the owner's email. Read fresh at run time, never frozen in the proposal |
| The request text | `context-model.ts` (`buildBuilderPrompt`) | Business text sits in a marked data block and is declared data, not instructions. `autonomous` mode: facts only, never ask a question; `collaborative`: the owner is present |
| Adapter | `provider/types.ts`, `provider/factory.ts` | Types only. The factory returns null for every setting until the external website builder adapter exists |
| Screens | Ready row and approval card (`website-approval-form.tsx`), Business page Website card (status only), Automation card, Tools test tool | |

## The Tools test tool (dev only)

`/tools/website`, tile "Website builder (test)". **Purpose:** build a website on demand, again and again, while testing.
**In production FoundNearBy suggests the website by itself, so the tool is off there.**

- Rule: `tool-policy.ts` (`canUseWebsiteTool`). On everywhere except `NODE_ENV=production`. `WEBSITE_TOOL=on` or `off`
  decides either way (for example `on` for a staging check).
- It is enforced in three places, so hiding the tile is never the only protection: the Tools catalog flag, the page (Not
  found), and both server actions (redirect away).
- "Run a test build" makes a new action with its **own key every run**, skips the "already built" check and the rests, and
  approves it at once. It is the same action type, approval and job the owner's own click uses; only the gates differ.
- "Generate like the owner would" uses the owner-click path (one site per business).
- The page shows the site's state, the latest runs, and the exact request the builder would receive.
- No Google connection is needed.

## Honest status

| Status | Means |
| --- | --- |
| `AWAITING_APPROVAL` | Suggested, waiting for the owner |
| `APPROVED` / `RUNNING` | Queued or starting |
| `FAILED` | With a plain reason (today: no builder connected). "Try again" re-queues it |
| `SUBMITTED` | (Slice B3) the builder accepted the request |
| `VERIFIED` | (Slice B3) only after FoundNearBy fetched the live address and found the business on it |

## Not built (slices B1 to B5)

The external website builder adapter, the identity link (sign-in without a second login), the context endpoint the builder calls, polling and
the live-address check, Edit and the same address, a public address (needs the builder team's domain), unpublish, plan limits.
The fork is untouched and nothing was pushed to it.

## Things to revisit in slice B3

- A failed approval keeps `approvedAt`, so the agent's 90-day rest after an approval also starts after a "not connected"
  failure: the agent will not suggest again for 90 days. "Try again" stays visible meanwhile.
- Test-tool runs (`source: dev_tool`) are left out of Needs you (`test-runs.ts`) and out of the agent's rule, because every
  run ends FAILED until a builder is connected. A real owner or agent build that fails is shown as any failed action.
- The build job runs in the `heavy` lane: only a worker serves it (`npm run worker`, and `dev:real` starts one). A worker started
  before this code needs a restart to know the job.

## Decisions taken here

- The agent's suggestion keeps the crowded-list rule even after the grace: a stuck profile queue never makes the website
  jump the queue, but it also never blocks it for ever (the grace applies only to "the Google work has settled").
- No "Generate website" button in production: the owner path exists in code (`owner_click`) and is reachable only through
  the test tool. Adding a production button later is one form.
- The Business page card is status only for the same reason.
