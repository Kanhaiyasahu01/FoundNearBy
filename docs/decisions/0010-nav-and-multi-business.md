# 0010. A leading competitor-like nav and multi-business active cookie

Status: Accepted
Date: 2026-11-16

## Context

a leading competitor organises the owner product around five phone tabs (Home,
Automation, Reviews, Business, Account) and an “overview for” business
switcher. FoundNearBy already had Actions / Tools as primary tabs and loaded a
single business (`take: 1`) per org. We need a leading competitor-shaped IA without claiming
sandbox-unsupported GBP posts/media as live features, and without a website
builder in this repo.

## Decision

1. Owner primary nav is Home · Automation · Reviews · Business · Account (≤5).
2. Active business is preference via HttpOnly cookie `lp_active_business`,
   always re-checked against org membership; never client authority.
3. Posts / media / Q&A appear as capability-gated **Soon** UI only until the
   Provider Adapter reports `supported`.

## Options considered

- **Keep Actions as a primary tab** — closer to the action spine, but diverges
  from a leading competitor and crowds the phone bar past five items.
- **One business per org forever** — simpler, but blocks agencies and multi-location
  owners that a leading competitor already supports.
- **Fake posts/media toggles while sandbox returns 501** — dishonest status;
  rejected by GBP adapter rules.

## Consequences

- Actions and Tools stay reachable from Home / Account / deep links; Agent
  activity badge moves to Automation; unanswered review drafts badge Reviews.
- `getWorkspace()` returns `business` + `businesses` in one query.
- Website builder remains out of scope (separate product later).
