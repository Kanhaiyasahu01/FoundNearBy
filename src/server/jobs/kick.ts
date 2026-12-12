import "server-only";

import { after } from "next/server";
import { jobHandlers, jobLanes } from "@/server/jobs/handlers";
import { LANES, typesInLanes, webLanes } from "@/server/jobs/lanes";
import { runJobs } from "@/server/jobs/runner";
import { prismaJobStore } from "@/server/jobs/store";

/**
 * Drain due jobs now. Used by the cron route and by `kickJobs`. Never throws:
 * a failed run leaves its jobs queued for the next one. Only lanes marked
 * `inWebProcess` run here; heavy work waits for the worker process.
 */
export async function runDueJobs(limit = 5): Promise<void> {
  try {
    const lanes = webLanes();
    await runJobs(prismaJobStore, jobHandlers, {
      limit,
      types: typesInLanes(jobLanes, lanes),
      timeoutMs: Math.max(...lanes.map((lane) => LANES[lane].timeoutMs)),
    });
  } catch (error) {
    console.error("jobs: run failed", { error: error instanceof Error ? error.name : "UnknownError" });
  }
}

/**
 * Run due jobs after the response is sent, so the owner's click returns
 * immediately and the work still starts without waiting for a cron tick. The
 * cron route is the safety net for anything this misses (a cold shutdown, a
 * delayed retry).
 */
export function kickJobs(): void {
  after(() => runDueJobs());
}
