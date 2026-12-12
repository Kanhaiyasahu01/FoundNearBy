import "server-only";

import { prisma } from "@/lib/prisma";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { shouldShowFirstRun } from "@/server/improvements/first-run-model";
import { isLlmConfigured } from "@/server/llm/config";

/** Whether the first-run card should show for this business now. Three cheap reads. */
export async function loadShowFirstRun(businessId: string): Promise<boolean> {
  const [row, access] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId },
      select: { postAutomation: true, profileImprovements: true },
    }),
    googleAccess(businessId),
  ]);
  if (!row) return false;
  return shouldShowFirstRun({
    postsSaved: row.postAutomation !== null,
    improvementsSaved: row.profileImprovements !== null,
    googleAllowed: access.allowed,
    aiOn: isLlmConfigured(),
  });
}
