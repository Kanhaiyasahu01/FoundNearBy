import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { transitionAction } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { listingWriteBlockReason } from "@/server/channels/gbp/listing-verification";
import { scheduleImageRelease } from "@/server/images/release-job";
import { approvedMediaCreateSchema } from "@/server/media/payload";
import { isSinglePhotoCategory, photoIsOnGoogle } from "@/server/media/readback";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  PermanentJobError,
  RetryJobError,
  type JobContext,
} from "@/server/jobs/types";

/** Apply an approved media create through the provider. */
export const GBP_MEDIA_APPLY_JOB = "gbp.media.apply";
/** Read-back verify for submitted media. */
export const GBP_MEDIA_VERIFY_JOB = "gbp.media.verify";

const VERIFY_DELAY_MS = 5_000;
const VERIFY_MAX_ATTEMPTS = 6;

const actionSchema = z.object({ actionId: z.string().min(1) });

/**
 * `gbp.media.apply`: create PHOTO media on the linked listing.
 */
export async function handleGbpMediaApply(
  payload: unknown,
  _ctx: JobContext
): Promise<void> {
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { actionId } = parsed.data;

  const claimed = await transitionAction(actionId, "APPROVED", "RUNNING", {
    incrementAttempts: true,
    lastError: null,
  });
  if (!claimed) return;

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      type: true,
      attempts: true,
      approvedPayload: true,
      business: { select: { organizationId: true, id: true } },
    },
  });
  if (!action || action.type !== "GBP_MEDIA_CREATE") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This action is not a media create",
    });
    return;
  }

  const approved = approvedMediaCreateSchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Approved media payload was missing or invalid",
    });
    return;
  }

  const target = await loadGbpTarget(action.business.id);
  if (!target) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "No Google profile is linked",
    });
    return;
  }

  const ready = await resolveGbpRead(
    action.business.organizationId,
    target.externalRef
  );
  if ("unavailable" in ready) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: `Cannot upload media: ${ready.unavailable}`,
    });
    return;
  }
  if (ready.provider.capabilities().media !== "supported") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This GBP backend cannot create media",
    });
    return;
  }

  const listingBlock = await listingWriteBlockReason(target.externalRef);
  if (listingBlock) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: listingBlock,
    });
    return;
  }

  const category = approved.data.category ?? "ADDITIONAL";

  let createdName: string;
  let previousGoogleUrl: string | null | undefined;
  try {
    const owner = { organizationId: action.business.organizationId };
    if (isSinglePhotoCategory(category)) {
      // Only one cover and one profile photo exist: remember what is there now, so the
      // read-back can tell our photo from the old one (a profile photo keeps one name).
      const current = await ready.provider.listMedia(owner, ready.resourceName);
      previousGoogleUrl =
        current.items.find((item) => item.category === category)?.googleUrl ?? null;
    }
    const created = await ready.provider.createMedia(owner, ready.resourceName, {
      mediaFormat: "PHOTO",
      sourceUrl: approved.data.sourceUrl,
      description: approved.data.description ?? null,
      category,
    });
    createdName = created.name;
  } catch (error) {
    if (error instanceof GbpError) {
      await transitionAction(actionId, "RUNNING", "APPROVED", {
        lastError: error.message.slice(0, 200),
      });
      throw new RetryJobError(error.message, 60);
    }
    throw error;
  }

  const queued = await prisma.$transaction(async (tx) => {
    const moved = await transitionAction(
      actionId,
      "RUNNING",
      "SUBMITTED",
      {
        submittedAt: new Date(),
        lastError: null,
      },
      tx
    );
    if (!moved) return null;
    await tx.action.update({
      where: { id: actionId },
      data: {
        approvedPayload: {
          ...approved.data,
          mediaName: createdName,
          ...(previousGoogleUrl !== undefined ? { previousGoogleUrl } : {}),
        },
      },
    });
    return enqueueJobIn(tx, {
      type: GBP_MEDIA_VERIFY_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_MEDIA_VERIFY_JOB}:${actionId}:${action.attempts}`,
      runAt: new Date(Date.now() + VERIFY_DELAY_MS),
      maxAttempts: VERIFY_MAX_ATTEMPTS,
    });
  });
  if (!queued) return;
  await wakeJob(queued);
}

/**
 * `gbp.media.verify`: read media back; VERIFIED when the name exists.
 */
export async function handleGbpMediaVerify(payload: unknown): Promise<void> {
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { actionId } = parsed.data;

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      type: true,
      status: true,
      approvedPayload: true,
      business: { select: { organizationId: true, id: true } },
    },
  });
  if (!action || action.type !== "GBP_MEDIA_CREATE") return;
  if (action.status !== "SUBMITTED") return;

  const approved = approvedMediaCreateSchema.safeParse(action.approvedPayload);
  if (!approved.success || !approved.data.mediaName) {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "Missing media name for verify",
    });
    return;
  }

  const target = await loadGbpTarget(action.business.id);
  if (!target) {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "No Google profile is linked",
    });
    return;
  }

  const ready = await resolveGbpRead(
    action.business.organizationId,
    target.externalRef
  );
  if ("unavailable" in ready) {
    throw new RetryJobError(ready.unavailable, 60);
  }
  if (ready.provider.capabilities().media !== "supported") {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "This GBP backend cannot read media",
    });
    return;
  }

  try {
    const remote = await ready.provider.getMedia(
      { organizationId: action.business.organizationId },
      approved.data.mediaName
    );
    if (!photoIsOnGoogle(approved.data, remote)) {
      throw new RetryJobError("Media not visible yet", 30);
    }
    const verified = await transitionAction(actionId, "SUBMITTED", "VERIFIED", {
      verifiedAt: new Date(),
      lastError: null,
    });
    // Google shows the photo. Our hosted copy is removed a day later, after Google has surely fetched
    // it (see RELEASE_DELAY_MS), never at this very moment.
    if (verified) await scheduleImageRelease(action.business.id, approved.data.sourceUrl);
  } catch (error) {
    if (error instanceof RetryJobError) throw error;
    if (error instanceof GbpError) {
      throw new RetryJobError(error.message, 60);
    }
    throw error;
  }
}
