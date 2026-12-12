import "server-only";

import { prisma } from "@/lib/prisma";
import { buildActivityReport, type ActivityReport } from "@/server/reports/model";

/**
 * What FoundNearBy did for one business since `since`. A single `groupBy`
 * (aggregated in the database, never fetch-all-then-count), scoped by the
 * `businessId` the caller took from the server session.
 */
export async function loadActivityReport(
  businessId: string,
  since: Date
): Promise<ActivityReport> {
  const groups = await prisma.action.groupBy({
    by: ["type", "status", "autoApproved"],
    where: { businessId, createdAt: { gte: since } },
    _count: { _all: true },
  });
  return buildActivityReport(
    groups.map((g) => ({
      type: g.type,
      status: g.status,
      autoApproved: g.autoApproved,
      count: g._count._all,
    }))
  );
}
