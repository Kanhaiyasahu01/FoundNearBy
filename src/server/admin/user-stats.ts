import "server-only";

import { prisma } from "@/lib/prisma";
import { UserRole } from "@/server/auth/roles";

export type UserCountsByRole = Record<UserRole, number>;

/**
 * Callers MUST have passed requireRole([UserRole.ADMIN]) — this module does
 * not authorize on its own.
 */
export async function countUsersByRole(): Promise<UserCountsByRole> {
  const rows = await prisma.user.groupBy({
    by: ["role"],
    _count: { _all: true },
  });

  const counts: UserCountsByRole = {
    [UserRole.OWNER]: 0,
    [UserRole.AGENCY]: 0,
    [UserRole.ADMIN]: 0,
  };
  for (const row of rows) counts[row.role] = row._count._all;
  return counts;
}
