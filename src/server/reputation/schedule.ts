import "server-only";

import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";
import {
  GBP_REVIEWS_SYNC_JOB,
  MANUAL_REVIEWS_DEDUP_WINDOW_MS,
  REVIEWS_SYNC_INTERVAL_MS,
  reviewsSyncBucket,
} from "@/server/reputation/schedule-policy";

export {
  GBP_REVIEWS_SYNC_JOB,
  REVIEWS_SYNC_INTERVAL_MS,
  reviewsSyncBucket,
} from "@/server/reputation/schedule-policy";

/**
 * Queue a reviews sync for one business (agent drafts unanswered replies).
 * Manual taps dedupe per minute; scheduled fan-out uses the 45m bucket.
 */
export async function queueReviewsSync(
  businessId: string,
  options?: { scheduled?: boolean }
): Promise<void> {
  const windowMs = options?.scheduled
    ? REVIEWS_SYNC_INTERVAL_MS
    : MANUAL_REVIEWS_DEDUP_WINDOW_MS;
  const bucket = reviewsSyncBucket(Date.now(), windowMs);
  await enqueueJob({
    type: GBP_REVIEWS_SYNC_JOB,
    payload: { businessId },
    idempotencyKey: `${GBP_REVIEWS_SYNC_JOB}:${businessId}:${bucket}`,
    maxAttempts: 3,
  });
  kickJobs();
}
