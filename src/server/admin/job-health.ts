import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getJobDispatcher } from "@/server/jobs/dispatcher";

/** Matches the queue's lock window (jobs/store.ts): a RUNNING job older than this is presumed dead. */
const STALE_LOCK_MS = 5 * 60 * 1000;
const FAILED_LIST_LIMIT = 25;
/** Extra attempts a manual retry grants, on top of those already spent. */
const MANUAL_RETRY_ATTEMPTS = 3;

/** A dead-lettered job as the admin screen needs it; `lastError` is already a safe class name or message. */
export type FailedJobView = {
  id: string;
  type: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  failedAt: Date;
};

/** Queue health at a glance. */
export type JobHealth = {
  queued: number;
  running: number;
  failed: number;
  /** QUEUED jobs that already failed once and are waiting out their backoff. */
  retrying: number;
  /** RUNNING with an expired lock: a crashed worker, to be re-claimed. */
  staleRunning: number;
  /** Age of the oldest job that is due but not started; null when nothing is waiting. */
  oldestDueSeconds: number | null;
  failedJobs: FailedJobView[];
};

/**
 * Snapshot of the job queue for operators: backlog, stuck work and dead letters.
 * Five bounded queries in parallel, no per-row loops. Callers MUST have passed
 * `requireRole([UserRole.ADMIN])`; this module does not authorize on its own.
 */
export async function getJobHealth(now = new Date()): Promise<JobHealth> {
  const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);
  const [byStatus, retrying, staleRunning, oldestDue, failedJobs] = await Promise.all([
    prisma.job.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.job.count({ where: { status: "QUEUED", attempts: { gt: 0 } } }),
    prisma.job.count({ where: { status: "RUNNING", lockedAt: { lt: staleBefore } } }),
    prisma.job.aggregate({
      where: { status: "QUEUED", runAt: { lte: now } },
      _min: { runAt: true },
    }),
    prisma.job.findMany({
      where: { status: "FAILED" },
      orderBy: { updatedAt: "desc" },
      take: FAILED_LIST_LIMIT,
      select: {
        id: true,
        type: true,
        attempts: true,
        maxAttempts: true,
        lastError: true,
        updatedAt: true,
      },
    }),
  ]);

  const count = (status: string) =>
    byStatus.find((row) => row.status === status)?._count._all ?? 0;
  const oldest = oldestDue._min.runAt;

  return {
    queued: count("QUEUED"),
    running: count("RUNNING"),
    failed: count("FAILED"),
    retrying,
    staleRunning,
    oldestDueSeconds: oldest ? Math.max(0, Math.round((now.getTime() - oldest.getTime()) / 1000)) : null,
    failedJobs: failedJobs.map(({ updatedAt, ...job }) => ({ ...job, failedAt: updatedAt })),
  };
}

/**
 * Put a dead-lettered job back in the queue with a fresh attempt budget.
 * Attempts are never reset (they fence out stale workers), the limit is raised
 * instead. Only a FAILED job moves, so a double click is harmless. Returns
 * whether this call re-queued it. Callers MUST be ADMIN.
 *
 * Note this re-runs the *job*. A `gbp.apply` job whose action is FAILED does
 * nothing (the action must be retried by the owner), by design.
 */
export async function retryFailedJob(id: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<
    Array<{ id: string; type: string; attempts: number; runAt: Date }>
  >(Prisma.sql`
    UPDATE "Job"
    SET "status" = 'QUEUED', "runAt" = now(), "lockedAt" = NULL,
        "maxAttempts" = "attempts" + ${MANUAL_RETRY_ATTEMPTS}, "updatedAt" = now()
    WHERE "id" = ${id} AND "status" = 'FAILED'
    RETURNING "id", "type", "attempts", "runAt"
  `);
  const job = rows[0];
  if (!job) return false;
  await getJobDispatcher().wake(job);
  return true;
}
