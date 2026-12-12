# 0009. Agent activity acknowledge ≠ delete on Google

Status: Accepted
Date: 2026-11-13

## Context

Autopilot can send review replies without an owner tap. products
still show a badge of “things the agent already sent” so the owner can review
mistakes. We need a clear separation between clearing that UX queue and changing
the listing on Google.

## Decision

- Unreviewed agent activity = `autoApproved` + status `SUBMITTED|VERIFIED` +
  `ownerAcknowledgedAt` null.
- **Acknowledge** only sets `ownerAcknowledgedAt`. It never calls the provider
  and never changes action status.
- **Edit** revises via `SUBMITTED|VERIFIED → APPROVED` and re-runs apply+verify
  with a new frozen `approvedPayload`.
- **Delete** queues `gbp.review.delete`, calls `deleteReviewReply`, confirms the
  reply is gone on read-back, then settles `DISMISSED` and acknowledges.

## Options considered

- **Reuse DISMISSED for acknowledge** — would mix “owner cancelled before send”
  with “owner saw the auto-send”, and would hide confirmed work from Done.
- **Delete on acknowledge** — too destructive; owners often just want to clear
  the badge after a good reply.
- **Separate AgentActivity table** — more schema for the same Action row we
  already have.

## Consequences

- Badge count is one indexed query (`businessId`, `autoApproved`,
  `ownerAcknowledgedAt`).
- Docs and UI must never say “deleted” when the owner only acknowledged.
- Revise transitions are legal in the status machine but only entered from
  owner edit/delete server actions, not from workers inventing them.
