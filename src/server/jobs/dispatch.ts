import { Queue } from "bullmq";
import type IORedis from "ioredis";
import type { Lane } from "@/server/jobs/lanes";

/** What a wake-up needs to know about a job that just became (or will become) due. */
export type JobWake = {
  id: string;
  type: string;
  /** The Job row's attempt count, so a retry gets a fresh wake-up id. */
  attempts: number;
  runAt: Date;
};

/**
 * Tells a worker "a job is (or will be) due". Purely a latency optimisation
 * over polling: the Postgres row decides what runs, so a lost, duplicated or
 * late wake-up is always harmless. Implementations must never throw.
 */
export interface JobDispatcher {
  wake(job: JobWake): Promise<void>;
}

/** Used when Redis is not configured: workers find jobs by polling Postgres. */
export const noopDispatcher: JobDispatcher = {
  async wake() {},
};

/** One BullMQ queue per lane, so lanes keep separate concurrency and backlog. */
export function laneQueueName(lane: Lane): string {
  return `jobs-${lane}`;
}

/** The part of a BullMQ `Queue` the dispatcher uses (a seam for tests). */
export type WakeQueue = Pick<Queue, "add">;

/** A wake-up may delay an owner's request by at most this long when Redis is unreachable. */
const WAKE_TIMEOUT_MS = 1500;

/** Reject after `ms`; BullMQ can otherwise wait indefinitely for a connection that never comes up. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("WakeTimeout")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export type BullDispatcherOptions = {
  /** Async so the registry can be loaded lazily (it imports modules that import the job store). */
  laneByType: () => Promise<Readonly<Record<string, Lane>>>;
  queueFor: (lane: Lane) => WakeQueue;
  /**
   * Resolves when the producer connection can take commands. Awaited (inside the
   * wake timeout) before a queue is created, because the first wake after boot
   * would otherwise hit a still-connecting socket and be dropped.
   */
  ready?: () => Promise<void>;
  now?: () => Date;
  wakeTimeoutMs?: number;
};

/**
 * BullMQ-backed dispatcher. The wake-up id is `<jobId>_<attempts>`: adding the
 * same wake twice is ignored by BullMQ, while a retry (new attempt count) gets
 * its own delayed wake-up. A type with no lane is skipped (never claimed anyway).
 */
export function createBullDispatcher(options: BullDispatcherOptions): JobDispatcher {
  const now = options.now ?? (() => new Date());
  return {
    async wake(job) {
      const lane = (await options.laneByType())[job.type];
      if (!lane) return;
      try {
        await withTimeout(
          (async () => {
            await options.ready?.();
            await options.queueFor(lane).add(
              "wake",
              { jobId: job.id },
              {
                jobId: `${job.id}_${job.attempts}`,
                delay: Math.max(0, job.runAt.getTime() - now().getTime()),
                removeOnComplete: true,
                removeOnFail: true,
              }
            );
          })(),
          options.wakeTimeoutMs ?? WAKE_TIMEOUT_MS
        );
      } catch (error) {
        // Redis is down or slow: the polling safety net will still find the job.
        console.error("jobs: wake-up failed", {
          lane,
          error: error instanceof Error ? error.name : "UnknownError",
        });
      }
    },
  };
}

/** Real queues over one shared producer connection, created on first use per lane. */
export function createLaneQueues(
  connection: IORedis,
  prefix: string
): (lane: Lane) => WakeQueue {
  const queues = new Map<Lane, Queue>();
  return (lane) => {
    let queue = queues.get(lane);
    if (!queue) {
      queue = new Queue(laneQueueName(lane), { connection, prefix, skipWaitingForReady: true });
      // A dead connection surfaces as an `error` event; without a listener it would crash the process.
      queue.on("error", (error) =>
        console.error("jobs: queue error", { lane, error: error.name })
      );
      queues.set(lane, queue);
    }
    return queue;
  };
}
