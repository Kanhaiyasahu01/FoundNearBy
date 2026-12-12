import "server-only";

import { prisma } from "@/lib/prisma";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { weekStartOf } from "@/server/optimization/weekly-plan";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { needsReviewAskNudge } from "@/server/reputation/ask-nudge-model";
import { loadConnectedPlaceId } from "@/server/reputation/review-request";

/**
 * Whether to show this week's "ask a customer for a review" reminder. Cheap reads only (no Google
 * call). The week is the same as the weekly plan's, in the business's time zone.
 */
export async function loadReviewAskNudge(businessId: string, now = new Date()): Promise<boolean> {
  const [access, placeId, link, { config }] = await Promise.all([
    googleAccess(businessId),
    loadConnectedPlaceId(businessId),
    prisma.reviewRequestLink.findUnique({ where: { businessId }, select: { lastSentAt: true, lastClickedAt: true } }),
    loadPostAutopilot(businessId),
  ]);
  return needsReviewAskNudge({
    ready: access.allowed && placeId !== null,
    weekStart: weekStartOf(now, config.timeZone).start,
    lastSentAt: link?.lastSentAt ?? null,
    lastClickedAt: link?.lastClickedAt ?? null,
  });
}
