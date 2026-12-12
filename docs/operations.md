# Operations (deploy and run)

Target: Docker on Coolify (Hetzner VPS for production, a second Coolify server
for stage), the same shape as the team's other products. **Status: the
architecture is deploy-ready; a `Dockerfile` and Coolify project are not
written yet**. This page is the plan and the
runbook to follow when that is done.

## Processes

| Process | Command | Scales by | Notes |
| --- | --- | --- | --- |
| **web** | `npm run build` then `npm start` | replicas | Serves the app. Runs `quick` jobs right after requests via `after()` |
| **worker** | `npm run worker` | replicas, or `WORKER_LANES` split | Same image as web, different command. Serves queued and retried jobs |
| **postgres** | managed or container | n/a | Source of truth. Use the **pooled** URL at runtime, the direct URL for migrations only |
| **redis** | `redis:7`, AOF on, `noeviction` | n/a | Wake-ups only. Optional for correctness |
| **scheduler** | Coolify scheduled task, every minute | n/a | `curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/jobs/run` |

Scaling guidance: add web replicas for traffic. Add worker replicas for job
throughput; claiming is safe across any number of them. Add a dedicated
`WORKER_LANES=heavy` worker when the first long job type (website generation)
arrives, and keep `quick` workers separate so slow work never delays fast work.

## Environment variables

Every variable is documented inline in `.env.example`. Production essentials:

| Variable | Used by | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | web, worker, migrate | pooled for runtime, direct for `prisma migrate deploy` |
| `AUTH_SECRET`, `AUTH_URL` | web | `AUTH_URL` is the public URL |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | web | sign-in only |
| `ADMIN_EMAILS` | web | bootstrap admins |
| `GBP_PROVIDER` and that backend's `GBP_*` values, `GBP_TOKEN_ENCRYPTION_KEY` | web, worker | the worker also talks to Google for apply and verify, so give it the same values |
| `REDIS_URL`, `QUEUE_PREFIX` | web, worker | `QUEUE_PREFIX` must differ per environment sharing a Redis |
| `WORKER_LANES` | worker | default all lanes |
| `CRON_SECRET` | web | the cron route is closed (404) without it |
| `HELP_WHATSAPP_NUMBER` | web | optional |
| `IMAGE_STORE` and that store's values (`CLOUDINARY_*`) | web | post photo hosting; the worker never uploads, only sends the stored URL. Unset = upload off. Secret stays in Coolify env |

Rules: secrets only in Coolify's env, never in the image or repo. The local
`GBP_PROVIDER=local` is refused in production by the factory.

## Deploy checklist

1. Build the image once; web and worker use it.
2. Run `npx prisma migrate deploy` (with `DIRECT_URL`) **before** starting the
   new web and worker. Migrations are additive-first so old and new code can
   overlap during the roll.
3. Start the worker with a **stop grace period longer than the longest lane
   timeout** (15 minutes plus margin). On SIGTERM it stops claiming and lets
   running jobs finish; anything that still dies is recovered by the stale-lock
   rule after 5 minutes.
4. Add the scheduler task for `/api/jobs/run`.
5. Smoke test: `SMOKE_BASE_URL=https://<app> npm run test:smoke`.

## Environments

| | Production | Stage |
| --- | --- | --- |
| Host | Hetzner VPS (Coolify) | the stage Coolify server |
| Database | its own | its own, never shared |
| Redis | its own, or shared with a unique `QUEUE_PREFIX` | same rule |
| Google | real provider after approval | sandbox or local replica |

Never point stage at the production database or at real Google credentials.

## Runbook

| Symptom | Check | Fix |
| --- | --- | --- |
| Approved action sits at "Approved, waiting to run" | Is a worker running? Is the `Job` row `QUEUED`? | Start the worker; `curl` the cron route to drain now |
| Jobs slow to start | Redis reachable from the worker? | Without Redis the poll still works (2 s); restore Redis for instant starts |
| A job is `FAILED` | Admin, then **Background jobs** (`/admin/jobs`): type, attempts and safe error | Fix the cause, then **Retry this job** (three more attempts). Never reset `attempts` by hand: it fences stale workers |
| Job stuck `RUNNING` | "Stuck" count on `/admin/jobs` (`lockedAt` older than 5 min) | It is reclaimed automatically, and the old worker is fenced out; if the handler hangs every time, the 2-minute timeout will abort and retry it |
| Action stuck at "Sent, confirming" | Is there a `gbp.verify` job for it? (`gbp.verify:<actionId>:<attempts>`) | Normal when Google is slow: wait for the delayed verify (or tap re-check on the Actions page). A SUBMITTED action without a verify job should not happen after the atomic enqueue; investigate the apply handler and job table if you see one |
| Owners cannot connect Google | `GBP_PROVIDER` and values set on **web**? key unchanged? | Changing `GBP_TOKEN_ENCRYPTION_KEY` makes stored grants unreadable; owners just reconnect |
| Audit never finishes | Worker or cron running? | Audits older than 10 minutes are treated as dead and can be restarted |

## Observability today

Plain `console` logs with error class names only (no payloads or secrets).
`/admin/jobs` is the queue-health view: waiting, running, retrying, stuck, age of
the oldest due job, and dead letters with manual retry. The scheduler call to
`/api/jobs/run` also prunes `SUCCEEDED` jobs older than 30 days (it returns
`{ ok, pruned }`, so a stuck prune shows in the scheduler log). Alerting, structured
logging and metrics are planned. Until alerts exist,
check `/admin/jobs` after each deploy and whenever an owner reports a stuck action.
