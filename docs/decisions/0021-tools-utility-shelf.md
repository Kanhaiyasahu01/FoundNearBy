# 0021. Tools tab is a utility shelf (not Home duplicates)

Status: Accepted
Date: 2026-11-18
Supersedes: catalog contents of [0014](./0014-tools-tray-nav.md), and the phone
Tools popup tray / desktop nested Tools children (Tools is now a plain tab →
hub page like Home; tab set from 0014 still stands)

## Context

Home became an app launcher (ADR 0020) listing every FoundNearBy product feature
from `tools-catalog.ts`. The Tools phone tray and desktop sidebar showed the
same catalog, so owners saw the same tiles twice. The Tools tab should hold
**actual utilities** (diagnostics / helpers), not a second copy of Home.

## Decision

1. Home keeps the product feature catalog (`tools-catalog.ts`).
2. Tools uses a separate utility catalog (`utility-tools-catalog.ts`): Check /
   Ideas groups. Visibility audit is **live** on Tools only; NAP, website scan,
   directories, competitors, and local keywords are honest **Soon** tiles
   (visible, not clickable).
3. `/tools` is a hub page (no redirect to Actions). The Tools primary tab
   navigates there directly (no popup tray, no nested sidebar children).
   Feature routes under `/tools/*` remain for Home deep links.
4. The Tools tab lights only for `/tools`, `/tools/audit`, and future
   `/tools/u/*` — not for `/tools/actions` and other product outlets.

## Options considered

- Keep one shared catalog for Home and Tools — rejected; duplicates Home.
- Delete product feature pages and only link from Home with new URLs —
  rejected; needless churn while deep links and redirects already work.
- Fill Tools with outbound third-party affiliate links — rejected for v1;
  prefer honest Soon until we own the check.

## Consequences

- ADR 0014’s feature tray catalog and popup/nested Tools chrome are superseded;
  the five-tab set remains.
- Building a new utility = one catalog row + (when live) a route under
  `/tools/audit` or `/tools/u/...`, then it appears on the hub grid.
- Owners open day-to-day work from Home; Tools is for checks and helpers.
