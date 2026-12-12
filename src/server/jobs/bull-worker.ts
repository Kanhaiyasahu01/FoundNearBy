import { Worker } from "bullmq";
import type IORedis from "ioredis";
import { laneQueueName } from "@/server/jobs/dispatch";
import { LANES, type Lane } from "@/server/jobs/lanes";
import { runJobs } from "@/server/jobs/runner";
import type { JobHandlers, JobStore } from "@/server/jobs/types";

export type BullWorkerOptions = {
  connection: IORedis;
  prefix: string;
  store: JobStore;
  handlers: JobHandlers;
  lane: Lane;
  /** Job types this lane serves (from the handler registry). */
  types: readonly string[];
};

/**
 * Start the BullMQ worker for one lane and return it (call `close()` to stop
 * after in-flight jobs finish). A wake-up carries no work of its own: it just
 * makes this worker claim the next due job of its lane from Postgres, so the
 * state machine, retries and dead-lettering stay exactly as in the polling
 * queue. BullMQ contributes instant delivery, delayed wake-ups and lane
 * concurrency. A wake-up that finds nothing due is a harmless no-op.
 */
export function startBullWorker(options: BullWorkerOptions): Worker {
  const config = LANES[options.lane];
  const worker = new Worker(
    laneQueueName(options.lane),
    async () => {
      await runJobs(options.store, options.handlers, {
        limit: 1,
        types: options.types,
        timeoutMs: config.timeoutMs,
      });
    },
    {
      connection: options.connection,
      prefix: options.prefix,
      concurrency: config.concurrency,
      // Auto-renewed while the event loop runs; a hard-killed worker's wake-up is re-delivered.
      lockDuration: 60_000,
    }
  );
  worker.on("error", (error) =>
    console.error("worker: redis error", { lane: options.lane, error: error.name })
  );
  return worker;
}
