import "server-only";

import { Channel, ChannelStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { queueReviewsSync } from "@/server/reputation/schedule";
import { REVIEWS_SYNC_INTERVAL_MS } from "@/server/reputation/schedule-policy";

export { isReviewsSyncDue } from "@/server/reputation/schedule-policy";

export type EnqueueDueReviewSyncsResult = {
  considered: number;
  enqueued: number;
};

/**
 * Fan out review syncs for connected businesses whose last successful sync is
 * older than the poll interval (or never synced). Oldest first; bounded take
 * so one cron tick cannot starve the job runner.
 */
export async function enqueueDueReviewSyncs(
  options: { limit?: number; now?: Date } = {}
): Promise<EnqueueDueReviewSyncsResult> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const now = options.now ?? new Date();
  const dueBefore = new Date(now.getTime() - REVIEWS_SYNC_INTERVAL_MS);

  const rows = await prisma.business.findMany({
    where: {
      OR: [{ lastReviewsSyncAt: null }, { lastReviewsSyncAt: { lt: dueBefore } }],
      locations: {
        some: {
          isPrimary: true,
          channels: {
            some: {
              channel: Channel.GOOGLE_BUSINESS_PROFILE,
              status: ChannelStatus.CONNECTED,
              externalId: { not: null },
            },
          },
        },
      },
    },
    orderBy: [{ lastReviewsSyncAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true },
  });

  let enqueued = 0;
  for (const row of rows) {
    await queueReviewsSync(row.id, { scheduled: true });
    enqueued += 1;
  }

  return { considered: rows.length, enqueued };
}
