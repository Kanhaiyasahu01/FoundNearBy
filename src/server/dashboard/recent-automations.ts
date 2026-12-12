import "server-only";

import { prisma } from "@/lib/prisma";
import { ACTION_STATUS_LABEL } from "@/server/actions/status";
import type { ActionStatus } from "@/generated/prisma/enums";

export type RecentAutomationItem = {
  id: string;
  title: string;
  status: ActionStatus;
  statusLabel: string;
  autoApproved: boolean;
  createdAt: Date;
};

/**
 * A leading competitor “Recent automations” feed: newest actions for this business (bounded).
 */
export async function listRecentAutomations(
  businessId: string,
  take = 8
): Promise<RecentAutomationItem[]> {
  const rows = await prisma.action.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      status: true,
      autoApproved: true,
      createdAt: true,
      type: true,
      recommendation: { select: { title: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    title: row.recommendation.title,
    status: row.status,
    statusLabel: ACTION_STATUS_LABEL[row.status],
    autoApproved: row.autoApproved,
    createdAt: row.createdAt,
  }));
}
