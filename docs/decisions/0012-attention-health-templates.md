# 0012. Attention feed, profile health, and reply templates

Status: Accepted
Date: 2026-11-16

## Context

Owners need a scannable Home “Needs you” list (failed + low-star + other
approvals), a profile health score that stays honest when Google capabilities
are missing, and saved reply snippets for mobile approve flows. Reference GBP
managers show similar patterns; FoundNearBy must keep Provider Adapter boundaries
and never invent published/verified Google claims.

## Decision

1. **Attention feed** ranks FoundNearBy `Action` rows only (failed → ≤3★ review
   replies → other awaiting). One bounded query; deep-link to Actions.
2. **Profile health** is deterministic over the canonical profile + open
   Actions. Unsupported GBP capabilities are `soon`, excluded from the score.
3. **Reply templates** are business-scoped Prisma rows with a 30-cap; the
   Action detail picker is a client leaf that fills the textarea. Approve /
   guardrails remain the only write path.

## Options considered

- Live Google health probes on every Home paint — rejected (latency + quota).
- Shared global template library — rejected (tenant isolation).
- Auto-insert templates into agent drafts — deferred; owner chooses on approve.

## Consequences

- Home DB cost grows by attention + two health counts (still parallel).
- `/account/templates` is a guest-private route (smoke covered).
- Docs: [attention-and-health](../modules/attention-and-health.md).
