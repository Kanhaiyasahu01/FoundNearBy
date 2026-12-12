import "server-only";

import { prisma } from "@/lib/prisma";
import {
  parsePostAutopilot,
  type AutopilotState,
  type PostAutopilotConfig,
} from "@/server/posts/autopilot-model";
import { localPostPayloadSchema } from "@/server/posts/payload";

/** Newest posts inspected for the plan; far more than `AUTOPILOT_AHEAD_MAX`. */
const STATE_TAKE = 60;

/** The business's auto-post settings and when the autopilot last drafted. One indexed read. */
export async function loadPostAutopilot(businessId: string): Promise<{
  config: PostAutopilotConfig;
  lastRunAt: Date | null;
}> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { postAutomation: true, lastPostAutopilotAt: true },
  });
  return {
    config: parsePostAutopilot(row?.postAutomation),
    lastRunAt: row?.lastPostAutopilotAt ?? null,
  };
}

/** Persist a full config (caller already authorized and validated it). */
export async function savePostAutopilot(
  businessId: string,
  config: PostAutopilotConfig
): Promise<void> {
  await prisma.business.update({
    where: { id: businessId },
    data: { postAutomation: parsePostAutopilot(config) },
  });
}

/** Stamp a run that actually drafted posts (shown on the Automation page). */
export async function markPostAutopilotRan(
  businessId: string,
  at: Date
): Promise<void> {
  await prisma.business.update({
    where: { id: businessId },
    data: { lastPostAutopilotAt: at },
  });
}

/**
 * What the planner needs: the publish times of posts that are still pending
 * (waiting or approved-and-queued) and how many wait for the owner. One bounded
 * query scoped to the business; the future filter happens in the pure planner
 * because the time lives inside the JSON payload.
 */
export async function loadAutopilotState(
  businessId: string
): Promise<AutopilotState> {
  const rows = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_LOCAL_POST",
      status: { in: ["AWAITING_APPROVAL", "APPROVED"] },
    },
    orderBy: { createdAt: "desc" },
    take: STATE_TAKE,
    select: { status: true, payload: true },
  });

  const scheduledTimes: Date[] = [];
  let waitingCount = 0;
  for (const row of rows) {
    if (row.status === "AWAITING_APPROVAL") waitingCount += 1;
    const payload = localPostPayloadSchema.safeParse(row.payload);
    const when = payload.success ? payload.data.scheduledFor : null;
    if (when) scheduledTimes.push(new Date(when));
  }
  return { scheduledTimes, waitingCount };
}
