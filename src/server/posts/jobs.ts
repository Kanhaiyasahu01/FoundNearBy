import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { transitionAction } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { listingWriteBlockReason } from "@/server/channels/gbp/listing-verification";
import { guardrailPackFor, runReplyGuardrails } from "@/server/guardrails";
import { scheduleImageRelease } from "@/server/images/release-job";
import { guardSubjectFor } from "@/server/posts/topic";
import {
  approvedLocalPostSchema,
} from "@/server/posts/payload";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  PermanentJobError,
  RetryJobError,
  type JobContext,
} from "@/server/jobs/types";

/** Apply an approved local post through the provider. */
export const GBP_POST_APPLY_JOB = "gbp.post.apply";
/** Read-back verify for a submitted local post. */
export const GBP_POST_VERIFY_JOB = "gbp.post.verify";

const VERIFY_DELAY_MS = 5_000;
const VERIFY_MAX_ATTEMPTS = 6;

const actionSchema = z.object({ actionId: z.string().min(1) });

/**
 * `gbp.post.apply`: create the local post on the linked listing. SUBMITTED +
 * delayed verify in one transaction after the provider accepts.
 */
export async function handleGbpPostApply(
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
      business: { select: { organizationId: true, id: true, category: true } },
    },
  });
  if (!action || action.type !== "GBP_LOCAL_POST") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This action is not a local post",
    });
    return;
  }

  const approved = approvedLocalPostSchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Approved post was missing or invalid",
    });
    return;
  }

  const guard = runReplyGuardrails({
    text: approved.data.summary,
    pack: guardrailPackFor(action.business.category),
    subject: guardSubjectFor(approved.data.topicType),
  });
  if (!guard.ok) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Post blocked by FoundNearBy checks before send",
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

  // Posts use read resolve (not writeProfile): Local supports posts without profile write.
  const ready = await resolveGbpRead(
    action.business.organizationId,
    target.externalRef
  );
  if ("unavailable" in ready) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: `Cannot post: ${ready.unavailable}`,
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
  if (ready.provider.capabilities().posts !== "supported") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This GBP backend cannot create posts",
    });
    return;
  }
  if (
    approved.data.topicType !== "STANDARD" &&
    ready.provider.capabilities().postEvents !== "supported"
  ) {
    // An offer or event without its dates would be a different post; never downgrade.
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This GBP backend cannot create offer or event posts",
    });
    return;
  }
  if (
    approved.data.imageUrl &&
    ready.provider.capabilities().postMedia !== "supported"
  ) {
    // Never send the text alone: the owner approved a post with this photo.
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This GBP backend cannot attach photos to posts",
    });
    return;
  }

  // A photo already on the listing: Google says a photo's address "may change over time", so look the
  // fresh address up now instead of trusting the one saved when the post was drafted or approved. The
  // name must be one of THIS listing's photos; any failure keeps the approved address.
  let photoUrl = approved.data.imageUrl ?? null;
  const photoName = approved.data.photoMediaName;
  if (photoUrl && photoName && photoName.startsWith(`${ready.resourceName}/media/`)) {
    try {
      const fresh = await ready.provider.getMedia({ organizationId: action.business.organizationId }, photoName);
      if (fresh?.googleUrl?.startsWith("https://")) photoUrl = fresh.googleUrl;
    } catch (error) {
      if (!(error instanceof GbpError)) throw error;
    }
  }

  let createdName: string;
  try {
    const created = await ready.provider.createLocalPost(
      { organizationId: action.business.organizationId },
      ready.resourceName,
      {
        summary: approved.data.summary,
        topicType: approved.data.topicType,
        event: approved.data.event,
        offer: approved.data.offer,
        callToActionUrl: approved.data.callToActionUrl,
        callToActionType: approved.data.callToActionType,
        imageUrl: photoUrl,
      }
    );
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
          postName: createdName,
        },
      },
    });
    return enqueueJobIn(tx, {
      type: GBP_POST_VERIFY_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_POST_VERIFY_JOB}:${actionId}:${action.attempts}`,
      runAt: new Date(Date.now() + VERIFY_DELAY_MS),
      maxAttempts: VERIFY_MAX_ATTEMPTS,
    });
  });
  if (!queued) return;
  await wakeJob(queued);
}

/**
 * `gbp.post.verify`: read the post back; VERIFIED only when the summary matches
 * and, if a photo was approved, the read-back shows a photo; an offer or event
 * must also read back as that topic with the same title.
 */
export async function handleGbpPostVerify(payload: unknown): Promise<void> {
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
  if (!action || action.type !== "GBP_LOCAL_POST") return;
  if (action.status !== "SUBMITTED") return;

  const approved = approvedLocalPostSchema.safeParse(action.approvedPayload);
  if (!approved.success || !approved.data.postName) {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "Missing post name for verify",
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
  if (ready.provider.capabilities().posts !== "supported") {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "This GBP backend cannot read posts",
    });
    return;
  }

  try {
    const remote = await ready.provider.getLocalPost(
      { organizationId: action.business.organizationId },
      approved.data.postName
    );
    if (!remote) {
      throw new RetryJobError("Post not visible yet", 30);
    }
    const remoteSummary = (remote.summary ?? "").trim();
    if (remoteSummary !== approved.data.summary.trim()) {
      throw new RetryJobError("Post summary not confirmed yet", 30);
    }
    if (approved.data.topicType !== "STANDARD") {
      // The read-back must be the same kind of post with the same title.
      if (
        remote.topicType !== approved.data.topicType ||
        remote.event?.title !== approved.data.event?.title
      ) {
        throw new RetryJobError("Post event details not confirmed yet", 30);
      }
    }
    if (approved.data.callToActionType && approved.data.topicType !== "OFFER") {
      // The button the owner approved must be the one Google shows (older posts, with no type, are not checked).
      if (remote.callToActionType !== approved.data.callToActionType) {
        throw new RetryJobError("Post button not confirmed yet", 30);
      }
    }
    if (approved.data.imageUrl && !remote.imageUrl) {
      // Google may re-host the photo, so only presence is compared.
      throw new RetryJobError("Post photo not confirmed yet", 30);
    }
    const verified = await transitionAction(actionId, "SUBMITTED", "VERIFIED", {
      verifiedAt: new Date(),
      lastError: null,
    });
    // The read-back can show OUR link before Google has fetched the photo, so our hosted copy is
    // removed a day later (see RELEASE_DELAY_MS), not at this moment.
    if (verified && approved.data.imageUrl) await scheduleImageRelease(action.business.id, approved.data.imageUrl);
  } catch (error) {
    if (error instanceof RetryJobError) throw error;
    if (error instanceof GbpError) {
      throw new RetryJobError(error.message, 60);
    }
    throw error;
  }
}
