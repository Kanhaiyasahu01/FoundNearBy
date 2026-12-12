"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import {
  MEDIA_DESCRIPTION_MAX,
  mediaCreatePayloadSchema,
} from "@/server/media/payload";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * Owner drafts a PHOTO upload Action. Never sends until approved.
 */
export async function createMediaDraftAction(
  formData: FormData
): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const business = workspace.business;

  const provider = getGbpProvider();
  if (!provider || provider.capabilities().media !== "supported") {
    redirect("/automation?media=soon");
  }

  const target = await loadGbpTarget(business.id);
  if (!target) {
    redirect("/tools/photos?error=" + encodeURIComponent("Connect Google first"));
  }

  const rawDesc = formData.get("description");
  const rawCategory = formData.get("category");
  const category = typeof rawCategory === "string" && rawCategory ? rawCategory : "ADDITIONAL";
  const parsed = mediaCreatePayloadSchema.safeParse({
    mediaFormat: "PHOTO",
    category,
    sourceUrl: formData.get("sourceUrl"),
    // Google accepts a description only on a non-cover photo, so a cover keeps none.
    description:
      category !== "COVER" && typeof rawDesc === "string" && rawDesc.trim()
        ? rawDesc.trim()
        : null,
  });
  if (!parsed.success) {
    const msg =
      parsed.error.issues[0]?.message ??
      `Use an https image URL (caption under ${MEDIA_DESCRIPTION_MAX} chars)`;
    redirect(`/tools/photos?error=${encodeURIComponent(msg)}`);
  }

  const key = `gbp.media_create:${business.id}:${Date.now()}`;
  const action = await prisma.$transaction(async (tx) => {
    const recommendation = await tx.recommendation.create({
      data: {
        businessId: business.id,
        key,
        title: "Upload Google photo",
        detail: parsed.data.sourceUrl.slice(0, 280),
        severity: "MEDIUM",
        status: "OPEN",
        evidenceLevel: "CANONICAL",
      },
      select: { id: true },
    });
    return tx.action.create({
      data: {
        businessId: business.id,
        recommendationId: recommendation.id,
        type: "GBP_MEDIA_CREATE",
        channel: "GOOGLE_BUSINESS_PROFILE",
        status: "AWAITING_APPROVAL",
        idempotencyKey: key,
        externalRef: target.externalRef,
        payload: parsed.data,
      },
      select: { id: true },
    });
  });

  redirect(`/actions/${action.id}`);
}
