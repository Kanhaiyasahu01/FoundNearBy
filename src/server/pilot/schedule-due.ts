import "server-only";

import { Channel, ChannelStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { enqueueJob } from "@/server/jobs/store";
import { PILOT_DAILY_JOB } from "@/server/pilot/daily-job";
import {
  isPilotDailyDue,
  PILOT_DAILY_INTERVAL_MS,
} from "@/server/pilot/policy";

export type EnqueueDuePilotDailyResult = {
  considered: number;
  enqueued: number;
};

/**
 * Fan out Pilot daily jobs for connected businesses past the 24h cadence.
 * Bounded so one cron tick cannot starve the runner.
 */
export async function enqueueDuePilotDaily(
  options: { limit?: number; now?: Date } = {}
): Promise<EnqueueDuePilotDailyResult> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const now = options.now ?? new Date();
  const dueBefore = new Date(now.getTime() - PILOT_DAILY_INTERVAL_MS);

  const rows = await prisma.business.findMany({
    where: {
      OR: [{ lastPilotDailyAt: null }, { lastPilotDailyAt: { lt: dueBefore } }],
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
    orderBy: [{ lastPilotDailyAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, lastPilotDailyAt: true },
  });

  let enqueued = 0;
  for (const row of rows) {
    if (!isPilotDailyDue(row.lastPilotDailyAt, now)) continue;
    await enqueueJob({
      type: PILOT_DAILY_JOB,
      payload: { businessId: row.id },
      idempotencyKey: `${PILOT_DAILY_JOB}:${row.id}:${now
        .toISOString()
        .slice(0, 10)}`,
      maxAttempts: 3,
    });
    enqueued += 1;
  }

  return { considered: rows.length, enqueued };
}
