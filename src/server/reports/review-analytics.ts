import "server-only";

import { prisma } from "@/lib/prisma";
import {
  buildReviewAnalytics,
  type ReviewAnalytics,
} from "@/server/reports/review-analytics-model";
import type { ReportWindow } from "@/server/reports/model";

/** Bound on replied reviews sampled for the median reply time. */
const REPLY_SAMPLE = 200;
const MINUTE_MS = 60_000;

/**
 * Review analytics for one business over a report window, from our synced `Review`
 * history. Four independent reads run in parallel after the caller has resolved
 * `businessId` from the session. Returns zero-state analytics when nothing has
 * been synced yet (never invents numbers).
 */
export async function loadReviewAnalytics(
  businessId: string,
  { since, priorSince }: ReportWindow
): Promise<ReviewAnalytics> {

  const [byStar, prior, repliedCount, replied] = await Promise.all([
    prisma.review.groupBy({
      by: ["starRating", "isTestData"],
      where: { businessId, reviewedAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.review.aggregate({
      where: {
        businessId,
        reviewedAt: { gte: priorSince, lt: since },
        starRating: { not: null },
      },
      _avg: { starRating: true },
      _count: { _all: true },
    }),
    prisma.review.count({
      where: {
        businessId,
        reviewedAt: { gte: since },
        replyComment: { not: null },
      },
    }),
    prisma.review.findMany({
      where: {
        businessId,
        reviewedAt: { gte: since },
        replyComment: { not: null },
        repliedAt: { not: null },
      },
      orderBy: { reviewedAt: "desc" },
      take: REPLY_SAMPLE,
      select: { reviewedAt: true, repliedAt: true },
    }),
  ]);

  return buildReviewAnalytics({
    byStar: byStar.map((row) => ({
      star: row.starRating,
      count: row._count._all,
      isTestData: row.isTestData,
    })),
    prior: { average: prior._avg.starRating, count: prior._count._all },
    repliedCount,
    replyMinutes: replied.flatMap((row) =>
      row.repliedAt
        ? [(row.repliedAt.getTime() - row.reviewedAt.getTime()) / MINUTE_MS]
        : []
    ),
  });
}
