# 0003. One approval spine, with honest statuses

Status: Accepted
Date: 2026-11-13

## Context

FoundNearBy will change a business's public presence (Google today; reviews,
posts, websites later). Mistakes there are visible to customers and may be hard
to undo. Owners also distrust tools that say "done" when nothing happened.

## Decision

Every external change flows through one path: **Recommendation, then Action,
then owner approval, then a job that sends the exact approved value, then a
read-back before we say "confirmed".** Statuses are a closed machine
(`AWAITING_APPROVAL, APPROVED, RUNNING, SUBMITTED, VERIFIED, FAILED, DISMISSED`);
`SUBMITTED` (accepted) is never shown as `VERIFIED` (seen in a fresh read).

## Options considered

- **Auto-apply obvious fixes.** Faster, but removes the owner's control and risks
  brand-impacting writes. Rejected until policy explicitly allows it per action type.
- **One-off flows per feature.** Quick to build, but every feature would reinvent
  approval, retries and status wording, and honesty would erode.
- **Shared spine (chosen).**

## Consequences

- The client never sets status, the approved value or idempotency keys; the
  server freezes `approvedPayload` at approval and sends only that.
- Transitions are conditional updates, so duplicates and races are harmless.
- Approving an action and queueing its job is one transaction.
- Test backends read "Confirmed in test mode", never "published on Google".
- New action types must reuse the spine and the vocabulary, not extend it.

Details: [action-spine](../modules/action-spine.md).
