import "server-only";

import { prisma } from "@/lib/prisma";
import { OPEN_STATUSES } from "@/server/improvements/weekly-model";

/**
 * The id of a services proposal that is still waiting or on its way to Google, or null. Used so that:
 * - only ONE services proposal is open at a time (a second tap or a later weekly run reuses it), and
 * - the daily check does not close it: detection proposes nothing for a business with no services of its own, and
 *   would otherwise treat that as "everything matches" and close the prepared proposal.
 */
export async function loadOpenServicesActionId(businessId: string): Promise<string | null> {
  const open = await prisma.action.findFirst({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: { in: [...OPEN_STATUSES] },
      payload: { path: ["field"], equals: "services" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return open?.id ?? null;
}
