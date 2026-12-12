import "server-only";

import { prisma } from "@/lib/prisma";

export type ResetResult =
  | { ok: true; othersRemain: boolean }
  | { ok: false; reason: "not_found" };

/**
 * Delete one business and everything FoundNearBy stored for it, so a Google import can start from
 * nothing. Every table that points at a business deletes with it (profile, location, Google link,
 * services, reviews, stored score and baseline, audits, actions and drafts, settings), so one delete
 * clears it all. Queued and past jobs name the business only inside their payload, so they are
 * removed by hand.
 *
 * This touches OUR database only. It makes no call to Google: nothing on the real listing is
 * changed or deleted. The business must belong to the caller's organization (checked here, never
 * trusted from the form), and other businesses in the organization are left alone.
 */
export async function resetBusiness(input: { organizationId: string; businessId: string }): Promise<ResetResult> {
  const { organizationId, businessId } = input;

  const owned = await prisma.business.findFirst({
    where: { id: businessId, organizationId },
    select: { id: true },
  });
  if (!owned) return { ok: false, reason: "not_found" };

  await prisma.$transaction([
    prisma.job.deleteMany({ where: { payload: { path: ["businessId"], equals: businessId } } }),
    prisma.business.delete({ where: { id: businessId } }),
  ]);

  const remaining = await prisma.business.count({ where: { organizationId } });
  return { ok: true, othersRemain: remaining > 0 };
}
