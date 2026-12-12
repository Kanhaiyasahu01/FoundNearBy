import "server-only";

import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";
import { POST_AUTOPILOT_JOB } from "@/server/posts/autopilot-job";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

/**
 * Queue one autopilot top-up for a business, only when the owner has it on.
 * `reason: "daily"` dedupes per UTC day (the Pilot cadence); `"saved"` dedupes
 * per minute so saving settings shows results quickly without a double-tap
 * creating two runs. Safe to call when it is off: it does nothing.
 */
export async function queuePostAutopilot(
  businessId: string,
  reason: "daily" | "saved"
): Promise<void> {
  const { config } = await loadPostAutopilot(businessId);
  if (!config.enabled) return;

  const now = new Date();
  const bucket =
    reason === "daily"
      ? now.toISOString().slice(0, 10)
      : `saved:${Math.floor(now.getTime() / 60_000)}`;
  await enqueueJob({
    type: POST_AUTOPILOT_JOB,
    payload: { businessId },
    idempotencyKey: `${POST_AUTOPILOT_JOB}:${businessId}:${bucket}`,
    maxAttempts: 3,
  });
  kickJobs();
}
