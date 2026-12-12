# Background jobs, lanes, the worker and Redis

**Purpose:** do slow, retry-prone or rate-limited work (audits, Google writes,
later website generation) **off the request path**, reliably, and safely when it
is retried or repeated.

**Code:** `src/server/jobs/`, `src/lib/redis.ts`, `scripts/worker.ts`,
`src/app/api/jobs/run/route.ts`, `src/server/admin/job-health.ts`. Decisions:
[ADR 0004](../decisions/0004-postgres-source-of-truth-with-redis-wakeups.md) (the
architecture) and [ADR 0006](../decisions/0006-job-system-hardening.md) (delivery
guarantees, fencing, ordering, operations).

## The idea in one paragraph

The **`Job` table in Postgres is the queue and the source of truth.** A job is a
row; it exists, is retried, and is reported on whether or not Redis is up.
**Redis (BullMQ) is only a doorbell**: it tells an idle worker "something is due
now" so jobs start in milliseconds instead of at the next poll. If the doorbell
is down, workers still find the job by polling the table. Lose Redis and the
system gets slower, never wrong.

```mermaid
flowchart LR
  A[Server action<br/>e.g. approve] -->|1. one transaction:<br/>status change + insert Job row| PG[(Postgres<br/>Job table)]
  A -->|2. after commit: wake| R[(Redis / BullMQ<br/>wake-up message)]
  A -->|3. kickJobs via after| WEB[In-process runner<br/>quick lane only]
  R --> W[Worker process<br/>scripts/worker.ts]
  PW[Slow poll 15s<br/>safety net] --> W
  CRON[/api/jobs/run<br/>scheduler/] --> WEB
  W -->|claim: FOR UPDATE SKIP LOCKED| PG
  WEB -->|claim| PG
  W --> H[Handler<br/>jobs/handlers.ts]
```

## What is and is not guaranteed

The queue gives **at-least-once execution**, not exactly-once. We prevent
concurrent duplicate *claims* and design handlers so that a repeat is harmless.

| Statement | True? |
| --- | --- |
| A committed job is not lost because Redis is down | Yes |
| Two workers cannot hold the same job at once | Yes (atomic claim) |
| A worker that lost its lease cannot change the job's state | Yes (fencing, below) |
| A failed or crashed job is retried | Yes, up to `maxAttempts`, then dead-lettered |
| The handler may run more than once for one job | **Yes** (a crash after the side effect but before `SUCCEEDED`) |
| An external side effect (a Google write) happens exactly once | **No.** The handler must make a repeat harmless |

Example: worker A sends the Google update, Google applies it, A crashes before
recording success. The lock goes stale, worker B re-claims and sends again.
That is safe here because the write **sets a fixed approved value**
(`approvedPayload`, frozen at approval) rather than incrementing anything, and
the handler first claims its own action state conditionally. Any new handler
must meet the same bar; prefer "set to value X" over "change by Y", and pass an
external idempotency key where the provider supports one.

## Pieces

| Piece | File | Job |
| --- | --- | --- |
| Job store | `store.ts` | Enqueue (idempotent), claim, extend lock, succeed, retry, fail |
| Runner | `runner.ts` | Runs claimed jobs, heartbeat, timeout, retry/backoff, dead-letter |
| Handlers + lane map | `handlers.ts` | The **only** list of what the app can run and in which lane |
| Lanes | `lanes.ts` | Concurrency, timeout, "may the web process run it" |
| Worker loop | `worker.ts` | Polling loops with jitter for one lane, graceful shutdown |
| BullMQ worker | `bull-worker.ts` | A wake-up consumer per lane |
| Dispatcher | `dispatch.ts`, `dispatcher.ts` | Sends wake-ups (no-op without Redis, never throws) |
| In-process kick | `kick.ts` | `after()` runs due quick jobs once the response is sent |
| Cron route | `app/api/jobs/run/route.ts` | Scheduler entry, `CRON_SECRET` bearer, closed if unset |
| Process | `scripts/worker.ts` | `npm run worker`: the separate worker process |

## Job life cycle

`QUEUED` → claimed as `RUNNING` (`attempts` + 1, `lockedAt` set) →
`SUCCEEDED`, or back to `QUEUED` with a later `runAt` (retry), or `FAILED`.

- **Claiming** is one SQL statement with `FOR UPDATE SKIP LOCKED`, so many
  workers (and the in-process runner) can poll together and never take the same
  job.
- **Retry:** exponential backoff 30s, 60s, 2m, 4m ... capped at 1 hour, up to
  `maxAttempts` (default 5). A handler can ask for a specific delay with
  `RetryJobError`.
- **`PermanentJobError`** fails at once (bad payload will never succeed).
- **Dead letter:** after the last attempt the row stays `FAILED` with `lastError`
  (a class name or safe message, never payload or secrets). It is queryable, not
  deleted.
- **Idempotency keys:** `idempotencyKey` is unique. Enqueueing the same key
  twice returns the **one** row (so a repeated *request* adds no second job),
  whatever state it is in. Key by the exact thing being done, for example
  `gbp.apply:<actionId>:<attempts>` (one approval, one job) or
  `audit.run:<auditId>`. If a key is reused for a **different type or payload**
  the enqueue throws `JobKeyConflictError` (and rolls back the caller's
  transaction) instead of silently treating two different jobs as one. Payloads
  are compared with sorted keys, since Postgres `jsonb` reorders them.
- **Crash recovery:** a worker heartbeats the lock every 60 seconds. A job
  `RUNNING` with a lock older than 5 minutes belonged to a dead process and is
  claimed again. A long job that keeps heartbeating is not stolen.
- **Fencing (lease ownership):** every claim increments `attempts`, and that
  number is the fencing token. Heartbeat, success, retry and failure are all
  `UPDATE ... WHERE id = ? AND status = 'RUNNING' AND attempts = <my claim>`.
  If worker A went quiet and worker B re-claimed, A's later writes match no row,
  return `false`, and change nothing, so A cannot mark B's job succeeded, undo a
  retry or keep a lock it lost. The runner reacts: a failed heartbeat aborts the
  handler through `signal` and records nothing (counted as `leaseLost` in the run
  summary). **Fencing protects queue state only.** An old worker's *outbound
  call* cannot be recalled; that is what the idempotent handlers are for.
  Because `attempts` is the fence, never reset it; manual retry raises
  `maxAttempts` instead.
- **Timeout:** each lane has one. A job over it is aborted through the
  `AbortSignal` in `JobContext` and retried; handlers doing long work must honour
  `context.signal`.

Handlers must be **safe to run more than once** (at-least-once delivery). That
is why every handler first claims its own state transition conditionally.

## Lanes

| Lane | Concurrency (per worker) | Timeout | Runs in web process? | Use for |
| --- | --- | --- | --- | --- |
| `quick` | 4 | 2 min | yes (right after the tap) | audits, GBP detect/apply/verify |
| `heavy` | 2 | 15 min | **never** | website generation, crawls, big imports (no job types yet) |

Concurrency is **not** rate limiting: four quick jobs can call Google at once.
Today a 429 or 5xx is retried inside the API client and then by the job's
backoff, which is enough at current volume. Per-Google-account and global
provider limits are planned ([ADR 0006](../decisions/0006-job-system-hardening.md)).

A job type missing from `jobLanes` is **never claimed** (safe during a rolling
deploy where an old worker meets a newer job). A worker serves the lanes in
`WORKER_LANES` (default all; an unknown name fails at start-up).

## Running it

```bash
npm run redis:up      # local Redis (host port 6381); Postgres is `docker compose up -d postgres`
npm run worker        # the worker; reads .env / .env.local
```

- **No `REDIS_URL`:** workers poll the table every 2 seconds per loop; the
  in-process kick still starts quick jobs right after a request.
- **With `REDIS_URL`:** one BullMQ worker per lane consumes wake-ups; a single
  loop at a 15 second poll remains as a safety net.
- Use a distinct `QUEUE_PREFIX` per environment that shares a Redis instance
  (default `foundnearby`), so stage and production never read each other's wakes.
- Redis should keep `appendonly yes` and `maxmemory-policy noeviction` (set in
  `docker-compose.yml`) so wake-ups are not silently evicted. Even if lost, the
  poll recovers.

## The web process is an accelerator, not the guarantee

`kickJobs()` runs due `quick` jobs with `after()` once the response is sent, so
the owner's tap starts work with no delay. It is **not durable**: the container
can restart mid-run. That is fine, because the job row is already committed and
a worker, the slow poll or the cron route will find it. It uses the **same
atomic claim** as the worker (`prismaJobStore.claimNext`), so the two can never
run one job concurrently.

## How wake-ups are made safe

- The wake id is `<jobId>_<attempts>`, so a duplicate wake collapses and a retry
  gets a fresh one. A delayed retry is scheduled with BullMQ `delay` until `runAt`.
- Wake only **after** the transaction commits (`wakeJob`); otherwise a worker
  could look for a row that is not visible yet.
- The dispatcher has a 1.5 second timeout, never throws, and the producer
  connection is fail-fast (no offline queue), so a Redis outage cannot hang or
  fail an owner's request.
- The producer connection is created lazily, so the **first** wake after a
  process boots meets a socket that is still connecting; with the offline queue
  off, BullMQ's own setup then fails ("Stream isn't writeable…", logged as
  `jobs: queue error` / `wake-up failed`). The dispatcher therefore awaits
  `whenRedisReady` (inside the same 1.5 s timeout) before it creates a queue.
  Before this fix the first wake after every dev restart was dropped; the job
  still ran (inline kick / safety-net poll), only the instant wake was lost.
- The wake processor does not carry the job; it just runs the same `runJobs`
  with limit 1 for that lane's types. The BullMQ job itself is removed on
  completion.

## Adding a job type

1. Write the handler (`unknown` payload, parse with Zod, throw `PermanentJobError`
   on bad input, be idempotent, honour `context.signal`).
2. Register it in `jobHandlers` **and** `jobLanes` in `handlers.ts`.
3. Enqueue from a server module with a stable `idempotencyKey`. If it must be
   atomic with a status change, use `enqueueJobIn(tx, ...)` inside the
   transaction, then `wakeJob(...)` after commit.
4. Put long work in `heavy`, and run a worker for it.
5. Add tests and update this page.

## Why not only Postgres, or only Redis

Short version of the ADR: Redis alone can lose a job on a restart and cannot be
updated in the same transaction as a business write; Postgres alone is correct
but polls. The hybrid keeps Postgres's correctness and adds Redis's speed, and
the Redis part can be removed without code changes elsewhere.

## Operating it

**Admin page** (`/admin/jobs`, ADMIN only, reached from the admin overview):
waiting, running, retrying after a failure, stuck (worker likely died), age of
the oldest due job, count of failed jobs, and the failed jobs themselves with
their safe error and a **Retry this job** button. The numbers come from
`getJobHealth()` (five parallel queries, no loops). A job that has been waiting
past its due time for more than two minutes, or any stuck or failed job, is
highlighted. Checked signed-in as admin (including phone width).

**Manual retry** (`retryFailedJob`) moves one `FAILED` job back to `QUEUED` now
and gives it three more attempts (it raises `maxAttempts`; it never resets
`attempts`). Only a `FAILED` job moves, so a double click is harmless. It re-runs
the *job*: a `gbp.apply` job whose action is `FAILED` still does nothing, because
the owner retries the action itself from the Actions page.

**Retention.** Each scheduler call to `/api/jobs/run` also deletes `SUCCEEDED`
jobs older than 30 days (`pruneFinishedJobs`, at most 500 per call).
`FAILED` jobs are kept for investigation; `QUEUED` and `RUNNING` are never
touched. Approval and change history lives on `Action` rows, not here, so
pruning job rows loses no audit trail.

## Known limits

- No alerting yet: failures are visible on the admin page, not pushed. Next
  step is an alert on `failed > 0`, `staleRunning > 0` or a growing oldest-due age.
- No per-tenant fairness or plan caps in the queue; no per-provider rate limit.
- Indexes today are `(status, runAt)` and the unique idempotency key. Add more
  (for example a partial index on due `QUEUED` rows) only from `EXPLAIN ANALYZE`
  on real data volume, not in advance.
- Long jobs: when website generation arrives, build it as a chain of small
  idempotent jobs (page by page, then publish) rather than one 15 minute job, so a
  late failure retries one stage instead of everything.

## Tests

`__tests__/unit/server/jobs/` (lanes, runner incl. heartbeat, timeout and lost
lease, worker loop, dispatcher incl. a hung Redis);
`__tests__/integration/db/job-store.test.ts` (claiming, lanes, stale locks, wake
after commit, transaction rollback, fencing against a re-claimed job,
idempotency-key conflicts); `__tests__/integration/db/job-ops.test.ts` (health,
manual retry, retention).
