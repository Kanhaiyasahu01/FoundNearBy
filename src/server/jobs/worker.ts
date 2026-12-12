import { LANES, type Lane } from "@/server/jobs/lanes";
import { runJobs } from "@/server/jobs/runner";
import type { JobHandlers, JobStore } from "@/server/jobs/types";

export type WorkerOptions = {
  store: JobStore;
  handlers: JobHandlers;
  lane: Lane;
  /** Job types this lane serves (from the handler registry). */
  types: readonly string[];
  /** Stop claiming new jobs when aborted; in-flight jobs finish first. */
  signal: AbortSignal;
  /** Wait between polls when the lane is empty. */
  pollMs?: number;
  /** Override the lane's concurrency (tests). */
  concurrency?: number;
};

const DEFAULT_POLL_MS = 2000;

/** Sleep that ends early on abort, so a shutdown never waits out a poll. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Long-running worker for one lane: `concurrency` independent loops, each
 * claiming one job at a time. Claiming is `SKIP LOCKED`, so any number of
 * worker processes can serve the same lane. Resolves once aborted and idle;
 * a job killed mid-run (hard stop) is re-claimed when its lock goes stale.
 */
export async function runWorker(options: WorkerOptions): Promise<void> {
  const config = LANES[options.lane];
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const concurrency = options.concurrency ?? config.concurrency;

  async function loop(): Promise<void> {
    while (!options.signal.aborted) {
      let processed = 0;
      try {
        const summary = await runJobs(options.store, options.handlers, {
          limit: 1,
          types: options.types,
          timeoutMs: config.timeoutMs,
        });
        processed = summary.processed;
      } catch (error) {
        // A database blip must not kill the worker; back off and poll again.
        console.error("worker: poll failed", {
          lane: options.lane,
          error: error instanceof Error ? error.name : "UnknownError",
        });
      }
      // Busy lane: claim again immediately. Empty or failing: wait, with jitter
      // so several loops and processes do not poll in lockstep.
      if (processed === 0) {
        await sleep(pollMs * (0.75 + Math.random() * 0.5), options.signal);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, loop));
}
