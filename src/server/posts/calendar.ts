import "server-only";

import { prisma } from "@/lib/prisma";
import {
  buildPostCalendar,
  type PostCalendar,
} from "@/server/posts/calendar-model";

/** Newest posts considered for the calendar (bounded; one query). */
const CALENDAR_ROWS = 60;

/**
 * Content calendar for one business: its recent post actions, split into
 * upcoming and history. One bounded query, scoped by `businessId` (the caller
 * resolves it from the server session). Shows FoundNearBy status honestly: a
 * post is only "confirmed" once the action is VERIFIED.
 */
export async function loadPostCalendar(
  businessId: string
): Promise<PostCalendar> {
  const rows = await prisma.action.findMany({
    where: { businessId, type: "GBP_LOCAL_POST" },
    orderBy: { createdAt: "desc" },
    take: CALENDAR_ROWS,
    select: {
      id: true,
      status: true,
      payload: true,
      approvedPayload: true,
      lastError: true,
      createdAt: true,
    },
  });
  return buildPostCalendar(rows);
}
