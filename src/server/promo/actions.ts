"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { guardrailPackFor } from "@/server/guardrails";
import { MIN_PROMO_STARS } from "@/server/promo/model";
import { writePromoCopy } from "@/server/promo/script";
import { canCreatePromo } from "@/server/promo/store";

/** Make (or reopen) the promo of one review. Words are written once; poster and video share them. */
export async function createPromoAction(formData: FormData): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const business = workspace?.business;
  if (!workspace || !business) redirect("/onboarding");
  const reviewId = z.string().min(1).max(64).safeParse(formData.get("reviewId"));
  if (!reviewId.success) redirect("/reviews/promo");

  const review = await prisma.review.findFirst({
    where: { id: reviewId.data, businessId: business.id, starRating: { gte: MIN_PROMO_STARS }, comment: { not: null } },
    select: { id: true, comment: true },
  });
  if (!review?.comment) redirect("/reviews/promo");

  const existing = await prisma.promo.findUnique({ where: { reviewId: review.id }, select: { id: true } });
  if (existing) redirect(`/reviews/promo/${existing.id}`);

  const pack = guardrailPackFor(business.category);
  // A health or legal client's words in an advert need their permission.
  if (pack !== "general" && formData.get("consent") !== "on") redirect("/reviews/promo?error=consent");
  if (!(await canCreatePromo(workspace.organizationId))) redirect("/upgrade");

  const { copy, byAi } = await writePromoCopy({
    businessId: business.id,
    businessName: business.name,
    category: business.category,
    comment: review.comment,
    pack,
  });
  const promo = await prisma.promo.upsert({
    where: { reviewId: review.id },
    create: { businessId: business.id, reviewId: review.id, byAi, ...copy },
    update: {},
    select: { id: true },
  });
  redirect(`/reviews/promo/${promo.id}`);
}
