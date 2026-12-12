import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { enqueueJob } from "@/server/jobs/store";
import { PermanentJobError } from "@/server/jobs/types";
import { runScanStep } from "@/server/local-intel";
import { getLocalIntelRuntime } from "@/server/local-intel-app/runtime";

/** One step of a Maps ranking scan: submit what is not sent, collect what is ready, then close or ask to run again. */
export const LOCAL_INTEL_SCAN_STEP_JOB = "local-intel.scan.step";

const payloadSchema = z.object({
  appRef: z.string().min(1),
  runId: z.string().min(1),
  round: z.number().int().min(0),
});

/** A few attempts per step is enough: the polling rounds are separate jobs, so attempts only cover real failures. */
const STEP_MAX_ATTEMPTS = 3;

/** Queues one step. Each polling round has its own key, so a repeated request is a no-op and a retry is not blocked. */
export async function enqueueScanStep(appRef: string, runId: string, round: number, delayMs = 0): Promise<void> {
  await enqueueJob({
    type: LOCAL_INTEL_SCAN_STEP_JOB,
    payload: { appRef, runId, round },
    idempotencyKey: `li-scan:${runId}:${round}`,
    runAt: new Date(Date.now() + delayMs),
    maxAttempts: STEP_MAX_ATTEMPTS,
  });
}

/**
 * The job handler. Idempotent: the module claims points atomically, so running a step twice never submits a point twice.
 * When a run is not finished it queues the next polling round; an account problem is logged for an alert.
 */
export async function handleLocalIntelScanStep(payload: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid local-intel scan payload");
  const runtime = getLocalIntelRuntime();
  if (runtime === null) throw new PermanentJobError("Local intelligence is not set up");

  const result = await runScanStep(
    {
      db: prisma,
      provider: runtime.provider,
      clock: () => new Date(),
      storeCompetitorIdentity: runtime.storeCompetitorIdentity,
      // Structured event line (names and ids only); `console.info` is the one place these are written.
      // eslint-disable-next-line no-console
      log: (event, fields) => console.info(event, fields),
    },
    { appRef: parsed.data.appRef, runId: parsed.data.runId },
  );

  if (result.alert === "account") {
    console.error("local_intel.account_problem", { runId: parsed.data.runId });
  }
  if (!result.finished && result.pollInMs !== null) {
    await enqueueScanStep(parsed.data.appRef, parsed.data.runId, result.round, result.pollInMs);
  }
}
