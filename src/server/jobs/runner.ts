import {
  JobLeaseLostError,
  JobTimeoutError,
  PermanentJobError,
  RetryJobError,
  type ClaimedJob,
  type JobHandler,
  type JobHandlers,
  type JobStore,
} from "@/server/jobs/types";

const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 300;
/** Well inside the store's stale-lock window, so a live job is never taken over. */
export const LOCK_HEARTBEAT_MS = 60 * 1000;

/** Exponential backoff after the Nth failed attempt: 30s, 60s, 2m, 4m … capped at 1h. */
export function backoffMs(attempts: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** Math.max(attempts - 1, 0), MAX_BACKOFF_MS);
}

/**
 * What we persist as `lastError`. Our own job errors carry a safe message;
 * anything else could contain SQL or tokens, so only its class name is kept.
 */
function describeError(error: unknown): string {
  if (
    error instanceof PermanentJobError ||
    error instanceof RetryJobError ||
    error instanceof JobTimeoutError
  ) {
    return error.message.slice(0, MAX_ERROR_LENGTH);
  }
  return error instanceof Error ? error.name : "UnknownError";
}

export type RunSummary = {
  processed: number;
  succeeded: number;
  retried: number;
  failed: number;
  /** Jobs another worker took over mid-run; this worker recorded nothing for them. */
  leaseLost: number;
};

export type RunOptions = {
  /** Most jobs one invocation may take, so a serverless run stays short. */
  limit?: number;
  now?: () => Date;
  /** Only claim these job types (a lane). Omit to claim any type. */
  types?: readonly string[];
  /** Abort and retry a job that runs longer than this. Omit for no timeout. */
  timeoutMs?: number;
  heartbeatMs?: number;
};

/**
 * Run one handler while keeping its lock alive. The heartbeat stops a long job
 * from looking crashed (and being run twice); the timeout aborts one that is
 * genuinely stuck. If a heartbeat finds the job now belongs to another worker
 * (our lock had gone stale), the handler is aborted and `JobLeaseLostError` is
 * thrown so we record nothing. A handler that ignores the abort signal may keep
 * running, which is why handlers must stay idempotent.
 */
async function runGuarded(
  job: ClaimedJob,
  handler: JobHandler,
  store: JobStore,
  now: () => Date,
  options: Pick<RunOptions, "timeoutMs" | "heartbeatMs">
): Promise<void> {
  const controller = new AbortController();
  let leaseLost = false;
  const heartbeat = setInterval(() => {
    store
      .extendLock(job.id, job.attempts, now())
      .then((owned) => {
        if (owned) return;
        leaseLost = true;
        controller.abort();
      })
      .catch((error: unknown) => {
        console.error("jobs: heartbeat failed", {
          error: error instanceof Error ? error.name : "UnknownError",
        });
      });
  }, options.heartbeatMs ?? LOCK_HEARTBEAT_MS);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const guards: Array<Promise<never>> = [];
  if (options.timeoutMs !== undefined) {
    guards.push(
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new JobTimeoutError());
        }, options.timeoutMs);
      })
    );
  }

  try {
    await Promise.race([
      handler(job.payload, {
        attempt: job.attempts,
        maxAttempts: job.maxAttempts,
        signal: controller.signal,
      }),
      ...guards,
    ]);
    // A handler that notices the abort and returns quietly did not finish its work.
    if (leaseLost) throw new JobLeaseLostError();
    if (controller.signal.aborted) throw new JobTimeoutError();
  } catch (error) {
    // The abort made the handler fail or time out, but the real cause was the lost lease.
    if (leaseLost) throw new JobLeaseLostError();
    throw error;
  } finally {
    clearInterval(heartbeat);
    if (timer) clearTimeout(timer);
  }
}

/**
 * Drain due jobs, one at a time, up to `limit`. Each failure is isolated: a
 * throwing handler schedules a retry (or dead-letters the job once attempts
 * run out) and the loop carries on with the next job.
 */
export async function runJobs(
  store: JobStore,
  handlers: JobHandlers,
  options: RunOptions = {}
): Promise<RunSummary> {
  const limit = options.limit ?? 5;
  const now = options.now ?? (() => new Date());
  const summary: RunSummary = {
    processed: 0,
    succeeded: 0,
    retried: 0,
    failed: 0,
    leaseLost: 0,
  };

  while (summary.processed < limit) {
    const job = await store.claimNext(now(), options.types);
    if (!job) break;
    summary.processed += 1;

    const handler = handlers[job.type];
    if (!handler) {
      const recorded = await store.markFailed(
        job.id,
        job.attempts,
        `No handler for job type "${job.type}"`
      );
      if (recorded) summary.failed += 1;
      else summary.leaseLost += 1;
      continue;
    }

    try {
      await runGuarded(job, handler, store, now, options);
      // `false`: the job was re-claimed while we finished; the new owner decides its fate.
      if (await store.markSucceeded(job.id, job.attempts)) summary.succeeded += 1;
      else summary.leaseLost += 1;
    } catch (error) {
      if (error instanceof JobLeaseLostError) {
        summary.leaseLost += 1;
        continue;
      }
      const message = describeError(error);
      const exhausted = job.attempts >= job.maxAttempts;
      let recorded: boolean;
      if (error instanceof PermanentJobError || exhausted) {
        recorded = await store.markFailed(job.id, job.attempts, message);
        if (recorded) summary.failed += 1;
      } else {
        const delay = error instanceof RetryJobError ? error.delayMs : backoffMs(job.attempts);
        recorded = await store.markRetry(
          job.id,
          job.attempts,
          message,
          new Date(now().getTime() + delay)
        );
        if (recorded) summary.retried += 1;
      }
      if (!recorded) summary.leaseLost += 1;
    }
  }
  return summary;
}
