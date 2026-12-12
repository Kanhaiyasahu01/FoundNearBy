# 0006. Hardening the job system: delivery guarantees, fencing, write order, operations

Status: Accepted
Date: 2026-11-13

Follow-up to [0004](./0004-postgres-source-of-truth-with-redis-wakeups.md). 0004
stays as the original decision (Postgres is the queue, Redis only wakes workers).
This record adds the reliability rules found in an architecture review of 0004
and the background-jobs implementation.

## Context

The review agreed with the architecture and asked us to strengthen it before
production. Each point was checked against the code first; some were real gaps,
some were already handled, some are later work.

## Decision

Adopted now:

1. **State the guarantee honestly: at-least-once execution.** We prevent
   concurrent duplicate claims and rely on idempotent handlers; we do not claim
   exactly-once side effects. Docs and comments say so.
2. **Fencing.** Every claim bumps `attempts`; all job state writes (heartbeat,
   success, retry, failure) apply only to the current claim generation. A worker
   that lost its lease can no longer change the job, and aborts when its heartbeat
   notices. No schema change: `attempts` already increments per claim.
3. **Idempotency-key conflict check.** Reusing a key for a different type or
   payload throws `JobKeyConflictError` instead of silently returning the old job.
4. **Write ordering per field.** Approved changes to the same business field are
   sent in approval order, and a change replaced by a newer approval is never
   sent (`checkWriteOrder`). Approval time is the revision; different fields and
   businesses stay concurrent.
5. **Operations.** An admin jobs page (health numbers, failed jobs, manual retry)
   and pruning of old `SUCCEEDED` jobs.

Planned, not built (and why):

- **Alerting** on failed, stuck or slow-to-start jobs. Needs an alert channel
  decision; the admin page is the interim.
- **Per-provider rate limiting and per-tenant fairness.** No volume yet; a 429 is
  already retried in the client and by backoff. Build when real usage shows
  pressure.
- **Partial or lane-specific indexes.** Tune from `EXPLAIN ANALYZE` on real data;
  today the table is small and `(status, runAt)` serves the claim.

## What the review claimed versus the code

| Review point | Finding |
| --- | --- |
| "Never runs the work twice" is too strong | Correct. The wording described enqueueing, but the lifecycle copy overreached. Fixed; at-least-once is now explicit |
| Lock reclaim needs fencing | Correct and real: state writes only checked the job id. Fixed |
| Weak idempotency keys (three opening-hours approvals would collapse) | Not the case in our design: job keys include the action id and attempt, and each approval is its own action. The real gap was silent acceptance of a conflicting payload. Fixed |
| Old jobs could overwrite newer approved values | Real but narrow (two approved actions for one field). Fixed with ordering by approval time, checked **after** claiming so two simultaneous starts cannot both send |
| Needs failed-job visibility and manual retry | Adopted (basic admin page) |
| Needs retention | Adopted for `SUCCEEDED` (30 days); `FAILED` kept |
| Rate limiting, fairness, indexes | Deferred as above |
| `after()` is not durable | Already how it works (a worker or cron finds the row); documented as a rule |
| Keep the architecture, no Kafka or RabbitMQ | Agreed; unchanged |

## Options considered for write ordering

- **A revision column on `Action` or per-business sequence.** More schema and
  migration work. The recommendation already identifies "one field of one
  business", and `approvedAt` already orders approvals, so no new column is needed.
- **A lock or serialized lane per business.** Needs a transaction held across an
  HTTP call (forbidden) or a new queue concept. The claim-then-check rule gives
  the same ordering with existing state.
- **Claim-then-check (chosen).**

## Consequences

- `JobStore` write methods take the claim generatio\n and return whether they
  applied; the runner counts `leaseLost` and records nothing for a lost job.
- `attempts` is now load-bearing: never reset it. Manual retry raises
  `maxAttempts`.
- The action status machine gains `RUNNING -> DISMISSED` (a change replaced before
  anything was sent). `SUBMITTED` cannot be dismissed.
- A change waiting for an earlier one retries every 30 seconds and, if the
  earlier change is still sending after the last attempt, fails with a message
  the owner can retry. Replacement is by approval time: if the newer change is
  later dismissed, the older one stays replaced and the owner re-approves.
- Fencing does **not** stop an old worker's already-issued outbound request. The
  frozen approved value and set-to-value writes remain what make repeats safe.

Details: [background-jobs](../modules/background-jobs.md),
[action-spine](../modules/action-spine.md).
