import "server-only";

import { prisma } from "@/lib/prisma";

const DAY_MS = 86_400_000;

/** What the stored reviews say (synced about every 45 minutes by the worker). */
export type ReviewStats = {
  total: number;
  /** Average of the rated reviews, or null when none is rated. */
  averageRating: number | null;
  replied: number;
  unansweredOverSevenDays: number;
  inLast90Days: number;
};

/**
 * Read review facts from the synced `Review` table: one bounded query, no Google call. Used by
 * the scan (rules) and by Home (the Reviews tile).
 */
export async function readReviewStats(businessId: string, now: Date): Promise<ReviewStats> {
  const rows = await prisma.review.findMany({
    where: { businessId },
    orderBy: { reviewedAt: "desc" },
    take: 500,
    select: { starRating: true, reviewedAt: true, replyComment: true },
  });
  const rated = rows.filter((r): r is typeof r & { starRating: number } => r.starRating !== null);
  const sevenDaysAgo = now.getTime() - 7 * DAY_MS;
  const ninetyDaysAgo = now.getTime() - 90 * DAY_MS;
  return {
    total: rows.length,
    averageRating: rated.length > 0 ? rated.reduce((sum, r) => sum + r.starRating, 0) / rated.length : null,
    replied: rows.filter((r) => Boolean(r.replyComment)).length,
    unansweredOverSevenDays: rows.filter((r) => !r.replyComment && r.reviewedAt.getTime() < sevenDaysAgo).length,
    inLast90Days: rows.filter((r) => r.reviewedAt.getTime() >= ninetyDaysAgo).length,
  };
}
