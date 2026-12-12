import type { GbpReview } from "@/server/channels/gbp/types";

/** Review as stored in our `Review` table (no ids, no sync bookkeeping). */
export type ReviewSnapshot = {
  reviewId: string;
  reviewName: string;
  starRating: number | null;
  comment: string | null;
  reviewerName: string | null;
  reviewedAt: Date;
  replyComment: string | null;
  repliedAt: Date | null;
};

function parseTime(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Map a provider review into a storable snapshot. A review without a readable
 * `createTime` is skipped (null): we never invent a date, because every
 * analytic here is time-based.
 */
export function toReviewSnapshot(review: GbpReview): ReviewSnapshot | null {
  const reviewedAt = parseTime(review.createTime);
  if (!reviewedAt) return null;
  return {
    reviewId: review.reviewId,
    reviewName: review.name,
    starRating: review.starRating,
    comment: review.comment,
    reviewerName: review.reviewerDisplayName,
    reviewedAt,
    replyComment: review.replyComment,
    repliedAt: review.replyComment
      ? (parseTime(review.replyUpdateTime) ?? null)
      : null,
  };
}

/** Fields that can change after a review is first seen. */
const MUTABLE_KEYS = [
  "starRating",
  "comment",
  "reviewerName",
  "replyComment",
] as const;

function sameDate(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

/**
 * Split incoming snapshots into rows to create and rows whose content changed.
 * Unchanged reviews produce no write, so a steady-state sync is one read.
 */
export function diffReviewSnapshots(
  existing: ReadonlyMap<string, ReviewSnapshot>,
  incoming: readonly ReviewSnapshot[]
): { toCreate: ReviewSnapshot[]; toUpdate: ReviewSnapshot[] } {
  const toCreate: ReviewSnapshot[] = [];
  const toUpdate: ReviewSnapshot[] = [];
  for (const next of incoming) {
    const prev = existing.get(next.reviewId);
    if (!prev) {
      toCreate.push(next);
      continue;
    }
    const changed =
      MUTABLE_KEYS.some((key) => prev[key] !== next[key]) ||
      !sameDate(prev.repliedAt, next.repliedAt);
    if (changed) toUpdate.push(next);
  }
  return { toCreate, toUpdate };
}
