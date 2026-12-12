/**
 * A job as handed to a handler after it was claimed. `attempts` already counts
 * this run (first run = 1). It doubles as the **fencing token**: every claim
 * bumps it, so a worker holding an older number has lost the job and every
 * state write it makes is refused (see `JobStore`).
 */
export type ClaimedJob = {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
};

/** Context a handler may use to decide how hard to try. */
export type JobContext = {
  attempt: number;
  maxAttempts: number;
  /**
   * Aborted when the job exceeds its lane timeout. A handler that makes long
   * calls (LLM, crawl) should pass it down; the queue cannot kill running code.
   */
  signal: AbortSignal;
};

/**
 * Another worker re-claimed this job (our lock went stale). Internal to the
 * runner: the job now belongs to the new owner, so the old one records nothing.
 */
export class JobLeaseLostError extends Error {
  constructor() {
    super("Job lease lost");
    this.name = "JobLeaseLostError";
  }
}

/** The same idempotency key was reused for a different job (type or payload). */
export class JobKeyConflictError extends Error {
  constructor() {
    super("Idempotency key already used by a different job");
    this.name = "JobKeyConflictError";
  }
}

/**
 * Handlers must be idempotent: the queue is at-least-once (a crashed worker's
 * job is re-claimed), so running twice must not repeat a side effect. The queue
 * fences its own state, but it cannot stop an old worker's outbound call.
 */
export type JobHandler = (payload: unknown, context: JobContext) => Promise<void>;

/** Handlers by `Job.type`. */
export type JobHandlers = Readonly<Record<string, JobHandler>>;

/** Do not retry: the failure will not fix itself (bad payload, owner must act). */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

/** Retry after a specific delay instead of the default backoff (for example a delayed read-back). */
export class RetryJobError extends Error {
  constructor(
    message: string,
    readonly delayMs: number
  ) {
    super(message);
    this.name = "RetryJobError";
  }
}

/** The job ran longer than its lane allows; retried like any other transient failure. */
export class JobTimeoutError extends Error {
  constructor() {
    super("Job timed out");
    this.name = "JobTimeoutError";
  }
}

/**
 * Persistence the runner needs; Prisma in production, memory in tests.
 *
 * **Fencing.** `attempt` is the claim generation returned by `claimNext`
 * (`ClaimedJob.attempts`). Every write below applies only while the job is still
 * RUNNING *at that generation*; otherwise it returns `false` and changes
 * nothing. So a worker whose lock went stale and was re-claimed can no longer
 * complete, retry, fail or heartbeat the job. This protects queue state only;
 * outbound side effects still rely on idempotent handlers.
 */
export interface JobStore {
  /**
   * Atomically take the next due job (or a stale RUNNING one), counting the
   * attempt. `types` limits the claim to those job types (a lane); an empty
   * list claims nothing, and `undefined` means any type.
   */
  claimNext(now: Date, types?: readonly string[]): Promise<ClaimedJob | null>;
  /** Heartbeat: keep a long job's lock fresh. `false` means the lease was lost. */
  extendLock(id: string, attempt: number, now: Date): Promise<boolean>;
  markSucceeded(id: string, attempt: number): Promise<boolean>;
  /** Back to QUEUED to run again at `runAt`. */
  markRetry(id: string, attempt: number, error: string, runAt: Date): Promise<boolean>;
  /** Out of attempts or permanent: stays visible as FAILED (dead letter). */
  markFailed(id: string, attempt: number, error: string): Promise<boolean>;
}
