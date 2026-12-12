import "server-only";

import { prisma } from "@/lib/prisma";
import type { ReviewReplySlaSnapshot } from "@/server/reputation/sla-types";

export type { ReviewReplySlaSnapshot } from "@/server/reputation/sla-types";
export { formatReviewReplySlaLine } from "@/server/reputation/copy";

/**
 * Unanswered review-reply drafts waiting on the owner (or autopilot queue).
 * One bounded query — count + oldest createdAt.
 */
export async function loadReviewReplySla(
  businessId: string,
  now = new Date()
): Promise<ReviewReplySlaSnapshot> {
  const rows = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_REVIEW_REPLY",
      status: "AWAITING_APPROVAL",
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { createdAt: true },
  });

  if (rows.length === 0) {
    return { awaitingCount: 0, oldestAwaitingAgeMinutes: null };
  }

  const oldestMs = now.getTime() - rows[0].createdAt.getTime();
  return {
    awaitingCount: rows.length,
    oldestAwaitingAgeMinutes: Math.max(0, Math.floor(oldestMs / 60_000)),
  };
}
