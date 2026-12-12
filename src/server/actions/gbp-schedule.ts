import "server-only";

import type { BusinessSnapshot } from "@/server/business/access";
import { GBP_DETECT_JOB } from "@/server/actions/gbp-jobs";
import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";

/** Requests inside one window share a job key, so they collapse into one check. */
const DEDUP_WINDOW_MS = 60_000;

/**
 * Queue (and start) one profile-vs-Google comparison for a business. Deduped
 * per minute, so a save burst or a double click asks once.
 */
export async function queueGbpCheck(businessId: string): Promise<void> {
  await enqueueJob({
    type: GBP_DETECT_JOB,
    payload: { businessId },
    idempotencyKey: `${GBP_DETECT_JOB}:${businessId}:${Math.floor(Date.now() / DEDUP_WINDOW_MS)}`,
    maxAttempts: 3,
  });
  kickJobs();
}

/**
 * Ask for a profile-vs-Google comparison in the background. A no-op when the
 * business has no connected Google listing, so owners without Google pay
 * nothing. Never touches Google on the request path: it only queues a job.
 */
export async function requestGbpCheck(
  business: Pick<BusinessSnapshot, "id" | "location">
): Promise<void> {
  const linked = business.location?.channels.some(
    (c) => c.channel === "GOOGLE_BUSINESS_PROFILE" && c.status === "CONNECTED"
  );
  if (!linked) return;

  await queueGbpCheck(business.id);
}
