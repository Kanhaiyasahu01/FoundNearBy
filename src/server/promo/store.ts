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

/** How long a new good review stays worth suggesting. */
const SUGGEST_DAYS = 14;

/**
 * The newest 4 or 5 star review with words, if it is recent and nothing was made from it yet. Only the
 * newest one: making it must not bring up an older one, which would feel like nagging.
 */
export async function loadPromoSuggestion(businessId: string, now: Date = new Date()) {
  const [business, review] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { promoSuggestions: true } }),
    prisma.review.findFirst({
      where: {
        businessId,
        starRating: { gte: MIN_PROMO_STARS },
        comment: { not: null },
        reviewedAt: { gte: new Date(now.getTime() - SUGGEST_DAYS * 24 * 60 * 60 * 1000) },
      },
      orderBy: { reviewedAt: "desc" },
      select: { starRating: true, reviewerName: true, promo: { select: { id: true } } },
    }),
  ]);
  if (!business?.promoSuggestions || !review || review.promo) return null;
  return { stars: review.starRating ?? MIN_PROMO_STARS, reviewer: review.reviewerName ?? "A customer" };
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
