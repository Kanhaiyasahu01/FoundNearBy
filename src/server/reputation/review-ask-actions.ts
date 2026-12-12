"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

/**
 * The owner tapped "send" on a ready review-request message. Counts it (a number and a time, never
 * the customer's name or phone). The business comes from the session, never the request. A failure
 * is silent on purpose: counting must never stop the owner sending the message.
 */
export async function logReviewAskAction(): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace?.business) return;
  await prisma.reviewRequestLink.updateMany({
    where: { businessId: workspace.business.id },
    data: { sentCount: { increment: 1 }, lastSentAt: new Date() },
  });
}
