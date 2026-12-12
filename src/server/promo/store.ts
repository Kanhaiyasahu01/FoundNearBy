import "server-only";

import { prisma } from "@/lib/prisma";
import { loadBillingState } from "@/server/billing/entitlement";
import { FREE_PROMOS, MIN_PROMO_STARS } from "@/server/promo/model";

/** Happy reviews with words in them, newest first. */
export async function listPromoReviews(businessId: string) {
  return prisma.review.findMany({
    where: { businessId, starRating: { gte: MIN_PROMO_STARS }, comment: { not: null } },
    orderBy: { reviewedAt: "desc" },
    take: 30,
    select: { id: true, starRating: true, comment: true, reviewerName: true },
  });
}

/** One saved promo of this business, with its review. */
export async function loadPromo(businessId: string, promoId: string) {
  return prisma.promo.findFirst({
    where: { id: promoId, businessId },
    include: { review: { select: { starRating: true, comment: true, reviewerName: true } } },
  });
}

/** Whether this workspace may turn one more review into a promo. */
export async function canCreatePromo(organizationId: string): Promise<boolean> {
  const billing = await loadBillingState(organizationId);
  if (!billing.enabled || billing.subscribed) return true;
  return (await prisma.promo.count({ where: { business: { organizationId } } })) < FREE_PROMOS;
}
