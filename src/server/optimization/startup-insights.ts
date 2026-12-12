import "server-only";

import { prisma } from "@/lib/prisma";
import { defaultPerformanceRange } from "@/server/gbp-insights/access";
import { rangeToInstants, summarizeReviews, type ReviewSnapshot } from "@/server/optimization/startup-insights-model";

/** The most reviews read for the snapshot (the same bound the review stats use). */
const REVIEW_LIMIT = 500;

export type ReviewSnapshotResult = {
  snapshot: ReviewSnapshot;
  /** Replies already drafted and waiting for the owner's OK (a different thing from reviews with no reply). */
  draftsWaiting: number;
  /** The first review check has run: 0 reviews then means "none yet", before it means "not read yet". */
  synced: boolean;
  /** At least one review came from a test backend, never real Google. */
  hasTestData: boolean;
};

/**
 * Where the reviews stand, from the stored reviews only (the review sync reads Google, this never does). Two
 * cheap reads plus the business row for the sync time.
 */
export async function loadReviewSnapshot(businessId: string, now = new Date()): Promise<ReviewSnapshotResult> {
  const [rows, draftsWaiting, business] = await Promise.all([
    prisma.review.findMany({
      where: { businessId },
      orderBy: { reviewedAt: "desc" },
      take: REVIEW_LIMIT,
      select: { starRating: true, reviewedAt: true, replyComment: true, isTestData: true },
    }),
    prisma.action.count({ where: { businessId, type: "GBP_REVIEW_REPLY", status: "AWAITING_APPROVAL" } }),
    prisma.business.findUnique({ where: { id: businessId }, select: { lastReviewsSyncAt: true } }),
  ]);

  return {
    snapshot: summarizeReviews(rows, now),
    draftsWaiting,
    synced: business?.lastReviewsSyncAt != null,
    hasTestData: rows.some((row) => row.isTestData),
  };
}

/**
 * How many updates FoundNearBy sent to Google (and Google confirmed or accepted) in the SAME 28 days the
 * performance numbers cover (`defaultPerformanceRange`), so "in the same 28 days" is literally true. Shown
 * beside the numbers as effort, never as their cause.
 */
export async function countUpdatesSentLast28Days(businessId: string, now = new Date()): Promise<number> {
  const { from, to } = rangeToInstants(defaultPerformanceRange(now));
  return prisma.action.count({
    where: {
      businessId,
      status: { in: ["SUBMITTED", "VERIFIED"] },
      submittedAt: { gte: from, lt: to },
    },
  });
}
