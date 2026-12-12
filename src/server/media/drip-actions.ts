"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { parseDripForm, planPhotoDrip } from "@/server/media/drip-model";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

/**
 * The owner schedules a batch of photos: each becomes a photo proposal waiting for approval, with
 * its own time (a steady drip, not a flood). Nothing is sent here; the owner approves the batch on
 * the Photos page and each photo then goes out at its time (ADR 0027). Times use the business's
 * time zone and posting hour from Auto posts, so the drip lands when posts do.
 */
export async function createPhotoDripAction(formData: FormData): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  const business = workspace.business;

  if (getGbpProvider()?.capabilities().media !== "supported") redirect("/automation?media=soon");
  const target = await loadGbpTarget(business.id);
  if (!target) redirect(`/tools/photos?error=${encodeURIComponent("Connect Google first")}`);

  const parsed = parseDripForm(formData);
  if (!parsed.ok) redirect(`/tools/photos?error=${encodeURIComponent(parsed.error)}`);

  const { config } = await loadPostAutopilot(business.id);
  // "As soon as I approve" has no times: each photo is sent right after approval (a few at a time if
  // Google's 10-edits-a-minute limit asks for a pause, the job retries).
  const slots =
    parsed.pace === "now"
      ? null
      : planPhotoDrip({ count: parsed.photos.length, pace: parsed.pace, now: new Date(), hour: config.hour, timeZone: config.timeZone });
  const batchId = randomBytes(8).toString("hex");

  await prisma.$transaction(async (tx) => {
    for (const [index, photo] of parsed.photos.entries()) {
      const key = `gbp.media_create:${business.id}:${batchId}:${index}`;
      const recommendation = await tx.recommendation.create({
        data: {
          businessId: business.id,
          key,
          title: "Upload Google photo",
          detail: `Photo ${index + 1} of ${parsed.photos.length}`,
          severity: "MEDIUM",
          status: "OPEN",
          evidenceLevel: "CANONICAL",
        },
        select: { id: true },
      });
      await tx.action.create({
        data: {
          businessId: business.id,
          recommendationId: recommendation.id,
          type: "GBP_MEDIA_CREATE",
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "AWAITING_APPROVAL",
          idempotencyKey: key,
          externalRef: target.externalRef,
          payload: {
            mediaFormat: "PHOTO",
            category: photo.category,
            sourceUrl: photo.url,
            description: photo.caption,
            tag: photo.tag,
            scheduledFor: slots ? slots[index].toISOString() : null,
            batchId,
          },
        },
        select: { id: true },
      });
    }
  });

  redirect(`/tools/photos?scheduled=${parsed.photos.length}`);
}
