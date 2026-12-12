import "server-only";

import { prisma } from "@/lib/prisma";
import type { OwnStanding } from "@/server/local-intel-app/competitor-analysis";

/** The owner's side of the comparison, from reviews already synced from Google. */
export async function loadOwnStanding(businessId: string, category: string): Promise<OwnStanding> {
  const [all, unanswered] = await Promise.all([
    prisma.review.aggregate({ where: { businessId }, _count: true, _avg: { starRating: true } }),
    prisma.review.count({ where: { businessId, replyComment: null } }),
  ]);
  const average = all._avg.starRating;
  return { rating: average === null ? null : Math.round(average * 10) / 10, reviewCount: all._count, unanswered, category };
}
