/**
 * Pure schedule helpers for reviews sync (no Prisma / job queue imports).
 * Safe for unit tests that must not pull Auth.js.
 */

/** Job type: pull reviews and open draft-reply actions. */
export const GBP_REVIEWS_SYNC_JOB = "gbp.reviews.sync";

/** Poll cadence (~45 minutes). Also used as the schedule bucket. */
export const REVIEWS_SYNC_INTERVAL_MS = 45 * 60 * 1000;

/** Manual "Check reviews" collapses double-clicks into one job per minute. */
export const MANUAL_REVIEWS_DEDUP_WINDOW_MS = 60_000;

/** Time-bucket string for schedule / manual idempotency keys. */
export function reviewsSyncBucket(
  nowMs = Date.now(),
  windowMs = REVIEWS_SYNC_INTERVAL_MS
): string {
  return String(Math.floor(nowMs / windowMs));
}

/**
 * Pure filter: is this business due for a review sync at `now`?
 */
export function isReviewsSyncDue(
  lastReviewsSyncAt: Date | null,
  now = new Date(),
  intervalMs = REVIEWS_SYNC_INTERVAL_MS
): boolean {
  if (lastReviewsSyncAt == null) return true;
  return now.getTime() - lastReviewsSyncAt.getTime() >= intervalMs;
}
