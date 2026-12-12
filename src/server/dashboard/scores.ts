import "server-only";

import { prisma } from "@/lib/prisma";
import { getLatestAudit } from "@/server/audit/access";
import { sendsWithoutTap, STARS } from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { computeCompleteness } from "@/server/business/completeness";
import type { BusinessSnapshot } from "@/server/business/access";
import { getGbpProvider } from "@/server/channels/gbp/factory";

export type DashboardScores = {
  /** 0–100 from latest complete audit, else profile completeness. */
  optimizationPercent: number;
  optimizationSource: "audit" | "completeness";
  /** 100 when any star rating's review reply rule sends on its own, else 0. */
  automationPercent: number;
  /** Average star rating from review-reply action payloads when available. */
  reviewAverage: number | null;
  reviewSampleSize: number;
};

/**
 * Home metric cards. Honest: optimization prefers audit score;
 * automation is policy coverage; reviews average only from known draft stars.
 */
export async function loadDashboardScores(
  business: BusinessSnapshot
): Promise<DashboardScores> {
  const [audit, rules, starRows] = await Promise.all([
    getLatestAudit(business.id),
    loadReviewReplyRules(business.id),
    prisma.action.findMany({
      where: {
        businessId: business.id,
        type: "GBP_REVIEW_REPLY",
        status: { in: ["AWAITING_APPROVAL", "SUBMITTED", "VERIFIED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { payload: true },
    }),
  ]);

  const completeness = computeCompleteness(business, {
    googleConnectAvailable: getGbpProvider() !== null,
  }).percent;

  const optimizationPercent =
    audit?.status === "COMPLETE" && audit.overallScore != null
      ? audit.overallScore
      : completeness;
  const optimizationSource =
    audit?.status === "COMPLETE" && audit.overallScore != null
      ? "audit"
      : "completeness";

  // Review replies are the only thing that can run without a tap (ADR 0027), so
  // the score is whether any star rating's rule sends on its own (ADR 0029).
  const automationPercent = STARS.some((star) =>
    sendsWithoutTap(rules.stars[star], star)
  )
    ? 100
    : 0;

  const stars: number[] = [];
  for (const row of starRows) {
    if (
      row.payload &&
      typeof row.payload === "object" &&
      !Array.isArray(row.payload) &&
      "starRating" in row.payload
    ) {
      const value = (row.payload as { starRating?: unknown }).starRating;
      if (typeof value === "number" && value >= 1 && value <= 5) {
        stars.push(value);
      }
    }
  }
  const reviewAverage =
    stars.length > 0
      ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10
      : null;

  return {
    optimizationPercent,
    optimizationSource,
    automationPercent,
    reviewAverage,
    reviewSampleSize: stars.length,
  };
}
