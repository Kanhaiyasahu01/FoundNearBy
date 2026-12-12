# 0014. Tools tray nav (Business off primary tabs)

Status: Accepted (catalog contents superseded by [0021](./0021-tools-utility-shelf.md))
Date: 2026-11-16
Supersedes: part of [0010](./0010-nav-and-multi-business.md) (primary tab set)

## Context

Five primary tabs with Business crowded Home and the bar. Owners need a clean
Home (scores, Needs you, health) and a PicsArt/Lightroom-style way to open
product features: tap Tools → bottom tray of FoundNearBy features (agent work,
posts, photos, audit, profile) — not unrelated utilities.

## Decision

1. Owner tabs: **Home · Automation · Reviews · Tools · Account**.
2. Phone **Tools** opens a bottom dock tray (`ToolsTrayTab`); desktop sidebar
   nests the same catalog under **Tools** as a standard shadcn `Collapsible`
   (click to open/close, chevron; Agent work → Actions / Pilot…), with
   `/tools/*` as the App Router outlet.
3. **Business profile** and businesses live under Account shortcuts and the
   Tools tray workspace group — not a primary tab.
4. Catalog is shared (`tools-catalog.ts`), capability-gated (posts/media/GBP).

## Options considered

- Keep Business as a tab — rejected; Home stays noisy and bar is full.
- Tools as a plain page only — rejected; loses the “tap tray” phone UX.

## Consequences

- ADR 0010 tab list is superseded for the fifth slot (Business → Tools tray).
- Multi-business cookie decision in 0010 still stands.
- Smoke/nav tests expect `/tools` in the owner tab set.
