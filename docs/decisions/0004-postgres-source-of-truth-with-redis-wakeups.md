# 0004. Postgres is the job queue; Redis only wakes workers

Status: Accepted
Date: 2026-11-13

Follow-up: [0006](./0006-job-system-hardening.md) adds delivery guarantees, fencing,
write ordering and operations on top of this decision. This record is unchanged.

## Context

We need background jobs for audits and Google writes now, and for long website
generation later. The team's other product runs BullMQ on Redis with Docker on
Coolify, so Redis infrastructure is familiar and affordable. Requirements: never
lose or double-run an approved change, start jobs fast, survive restarts, and
allow long jobs without blocking web requests.

## Decision

A **`Job` table in Postgres is the source of truth** (state, retries, history,
dead letters). **BullMQ on Redis carries only wake-up messages** so idle workers
start immediately. Workers always keep a slow poll of the table as a safety net.
Jobs run in **lanes** (`quick`, `heavy`) with their own concurrency and timeout,
in a separate worker process (`npm run worker`) that shares the app image.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Postgres only | One datastore; the job insert is in the same transaction as the business write; simple ops | Latency is the polling interval; heavy fan-out is less elegant |
| Redis/BullMQ only | Instant dispatch, rich scheduling, familiar to the team | The job is not in the same transaction as the write (approve could commit without its job, or the reverse); Redis loss can lose jobs; a second source of truth |
| **Hybrid (chosen)** | Postgres correctness plus Redis speed; Redis can fail or be removed with no data loss; same infra the team already runs | Two moving parts; wake-ups must be handled carefully (after commit, idempotent) |

Postgres alone would already handle website generation, because the work itself
runs in a worker, not in the queue. The hybrid was chosen for faster starts and
to match existing infrastructure without giving up transactional safety.

## Consequences

- Approving an action and inserting its job is **one transaction**; the wake-up
  is sent only after commit (`enqueueJobIn` plus `wakeJob`).
- Wake-ups are best effort and never throw; a lost one costs seconds, not data.
- Handlers must be idempotent (at-least-once delivery) and honour the abort signal.
- Long work needs a `heavy` lane worker and a container stop timeout above the
  lane timeout.
- Redis settings: AOF on, `noeviction`; a distinct `QUEUE_PREFIX` per environment.
- To drop Redis later: unset `REDIS_URL`. Nothing else changes.
- To move to Redis-first later is possible but needs an outbox so the transaction
  guarantee is kept; do not skip that step.

Details: [background-jobs](../modules/background-jobs.md),
[operations](../operations.md).
