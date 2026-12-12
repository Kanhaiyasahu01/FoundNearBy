import "server-only";

import { prisma } from "@/lib/prisma";

export type PilotRunView = {
  id: string;
  summary: string | null;
  completedAt: Date | null;
  startedAt: Date;
};

/**
 * Latest Pilot daily AgentRuns for the Automation hub (bounded).
 */
export async function listRecentPilotRuns(
  businessId: string,
  take = 5
): Promise<readonly PilotRunView[]> {
  const rows = await prisma.agentRun.findMany({
    where: { businessId, kind: "pilot.daily" },
    orderBy: { startedAt: "desc" },
    take: Math.min(Math.max(take, 1), 20),
    select: {
      id: true,
      summary: true,
      completedAt: true,
      startedAt: true,
    },
  });
  return rows;
}

/**
 * When the Pilot last finished for this business (from Business stamp).
 */
export async function getLastPilotDailyAt(
  businessId: string
): Promise<Date | null> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { lastPilotDailyAt: true },
  });
  return row?.lastPilotDailyAt ?? null;
}
