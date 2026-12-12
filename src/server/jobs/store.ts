import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { JobStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { getJobDispatcher } from "@/server/jobs/dispatcher";
import { JobKeyConflictError, type ClaimedJob, type JobStore } from "@/server/jobs/types";

/** A RUNNING job older than this belonged to a crashed worker and may be re-claimed. */
const STALE_LOCK_MS = 5 * 60 * 1000;

/**
 * Postgres-backed queue. `FOR UPDATE SKIP LOCKED` lets several workers (a cron
 * hit and an `after()` kick) poll at once without taking the same job.
 */
export const prismaJobStore: JobStore = {
  async claimNext(now, types) {
    if (types && types.length === 0) return null;
    const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);
    // Types come from our own handler registry, but are still bound as parameters.
    const typeFilter = types
      ? Prisma.sql`AND "type" IN (${Prisma.join(types)})`
      : Prisma.empty;
    const rows = await prisma.$queryRaw<ClaimedJob[]>(Prisma.sql`
      UPDATE "Job"
      SET "status" = 'RUNNING', "lockedAt" = ${now}, "attempts" = "attempts" + 1, "updatedAt" = ${now}
      WHERE "id" = (
        SELECT "id" FROM "Job"
        WHERE (
          ("status" = 'QUEUED' AND "runAt" <= ${now})
          OR ("status" = 'RUNNING' AND "lockedAt" < ${staleBefore})
        ) ${typeFilter}
        ORDER BY "runAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id", "type", "payload", "attempts", "maxAttempts"
    `);
    return rows[0] ?? null;
  },

  async extendLock(id, attempt, now) {
    // Only the current owner of a still-RUNNING job: a finished job must not be
    // resurrected by a late beat, and a stale worker must not keep a lock it lost.
    const result = await prisma.job.updateMany({
      where: { id, status: "RUNNING", attempts: attempt },
      data: { lockedAt: now },
    });
    return result.count === 1;
  },

  async markSucceeded(id, attempt) {
    const result = await prisma.job.updateMany({
      where: { id, status: "RUNNING", attempts: attempt },
      data: { status: "SUCCEEDED", lockedAt: null, lastError: null },
    });
    return result.count === 1;
  },

  async markRetry(id, attempt, error, runAt) {
    let job;
    try {
      job = await prisma.job.update({
        where: { id, status: "RUNNING", attempts: attempt },
        data: { status: "QUEUED", lockedAt: null, lastError: error, runAt },
        select: { id: true, type: true, attempts: true, runAt: true },
      });
    } catch (failure) {
      // P2025: no row matches, meaning another worker owns the job now.
      if (failure instanceof Prisma.PrismaClientKnownRequestError && failure.code === "P2025") {
        return false;
      }
      throw failure;
    }
    // Wake a worker when the retry falls due; polling covers it if this is lost.
    await getJobDispatcher().wake(job);
    return true;
  },

  async markFailed(id, attempt, error) {
    const result = await prisma.job.updateMany({
      where: { id, status: "RUNNING", attempts: attempt },
      data: { status: "FAILED", lockedAt: null, lastError: error },
    });
    return result.count === 1;
  },
};

export type EnqueueInput = {
  type: string;
  payload: Prisma.InputJsonValue;
  /**
   * Same key = same job: enqueueing twice returns the one row. Reusing a key for
   * a different type or payload throws `JobKeyConflictError` instead of being
   * silently treated as the same job.
   */
  idempotencyKey: string;
  runAt?: Date;
  maxAttempts?: number;
};

/** What a wake-up needs; returned by `enqueueJobIn` so the caller can wake after its transaction commits. */
export type QueuedJob = {
  id: string;
  type: string;
  status: JobStatus;
  attempts: number;
  runAt: Date;
};

/**
 * Insert the job row using the caller's client, so it can share a transaction
 * with the business write that makes the job necessary (for example approving
 * an action). Does NOT wake a worker: wake only after the transaction commits
 * (`wakeJob`), otherwise a worker could look for a row that is not visible yet.
 * Same `idempotencyKey` = same row, whatever state it is in, provided it is the
 * same job (type and payload); a key reused for something else throws
 * `JobKeyConflictError`, which also rolls back the caller's transaction.
 */
export async function enqueueJobIn(
  client: Prisma.TransactionClient,
  input: EnqueueInput
): Promise<QueuedJob> {
  const row = await client.job.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    update: {},
    create: {
      type: input.type,
      payload: input.payload,
      idempotencyKey: input.idempotencyKey,
      runAt: input.runAt ?? new Date(),
      maxAttempts: input.maxAttempts ?? 5,
    },
    select: { id: true, type: true, payload: true, status: true, attempts: true, runAt: true },
  });
  const { payload, ...queued } = row;
  if (row.type !== input.type || canonicalJson(payload) !== canonicalJson(input.payload)) {
    throw new JobKeyConflictError();
  }
  return queued;
}

/**
 * JSON text with object keys sorted, so two payloads that mean the same thing
 * compare equal however Postgres (`jsonb` reorders keys) hands them back.
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Tell a worker a committed job is due. Best effort and idempotent (same id is
 * ignored by the queue; an extra wake-up finds nothing due); the Postgres row
 * and the worker's safety-net poll are what actually guarantee delivery.
 */
export async function wakeJob(job: QueuedJob): Promise<void> {
  if (job.status === "QUEUED") await getJobDispatcher().wake(job);
}

/**
 * Queue a job once. A second call with the same `idempotencyKey` is a no-op,
 * whatever state the first one is in, which makes retries of the *request* safe.
 * Use `enqueueJobIn` inside a transaction when the job must commit atomically
 * with another write.
 */
export async function enqueueJob(input: EnqueueInput): Promise<void> {
  await wakeJob(await enqueueJobIn(prisma, input));
}
