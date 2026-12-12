import "server-only";

import { Channel, ChannelStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import type { ReviewsSyncPlan } from "@/server/reputation/planned-types";
import { REVIEWS_SYNC_INTERVAL_MS } from "@/server/reputation/schedule-policy";

export type { ReviewsSyncPlan } from "@/server/reputation/planned-types";
export { formatReviewsSyncPlanLine } from "@/server/reputation/copy";

/**
 * Planned review-check copy for the Actions workboard. Interval is FoundNearBy’s
 * poll cadence, not a Google delivery guarantee.
 */
export async function loadReviewsSyncPlan(
  businessId: string,
  now = new Date()
): Promise<ReviewsSyncPlan> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      lastReviewsSyncAt: true,
      locations: {
        where: { isPrimary: true },
        take: 1,
        select: {
          channels: {
            where: {
              channel: Channel.GOOGLE_BUSINESS_PROFILE,
              status: ChannelStatus.CONNECTED,
            },
            take: 1,
            select: { id: true },
          },
        },
      },
    },
  });

  const connected = (business?.locations[0]?.channels.length ?? 0) > 0;
  if (!connected || !business) {
    return {
      connected: false,
      lastReviewsSyncAt: null,
      minutesUntilNext: null,
    };
  }

  const last = business.lastReviewsSyncAt;
  if (!last) {
    return {
      connected: true,
      lastReviewsSyncAt: null,
      minutesUntilNext: 0,
    };
  }

  const dueAt = last.getTime() + REVIEWS_SYNC_INTERVAL_MS;
  const remainingMs = dueAt - now.getTime();
  return {
    connected: true,
    lastReviewsSyncAt: last,
    minutesUntilNext: remainingMs <= 0 ? 0 : Math.ceil(remainingMs / 60_000),
  };
}
