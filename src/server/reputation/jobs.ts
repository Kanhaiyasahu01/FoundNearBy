import "server-only";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { loadBusinessSnapshot } from "@/server/business/access";
import {
  isTestBackendExternalId,
  parseGbpExternalId,
} from "@/server/channels/gbp/connection";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { listingWriteBlockReason } from "@/server/channels/gbp/listing-verification";
import {
  loadGbpTarget,
  resolveGbp,
} from "@/server/actions/gbp-target";
import { transitionAction } from "@/server/actions/store";
import { maybeAutoApproveActions } from "@/server/automation/auto-approve";
import {
  assertReplyPassed,
  guardrailPackFor,
  runReplyGuardrails,
} from "@/server/guardrails";
import { draftReviewReply } from "@/server/reputation/draft-reply";
import { detectLanguage, originalReviewText, replyInWrongLanguage } from "@/server/reputation/review-language";
import {
  approvedReviewReplySchema,
  reviewReplyPayloadSchema,
  type ReviewReplyPayload,
} from "@/server/reputation/payload";
import { LlmError, LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { stubReply } from "@/server/reputation/stub-reply";
import { kickJobs } from "@/server/jobs/kick";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  PermanentJobError,
  RetryJobError,
  type JobContext,
} from "@/server/jobs/types";
import { ruleForStars, type ReplySource } from "@/server/reputation/reply-rules";
import { isBacklog, planReviewDrafts } from "@/server/reputation/backlog-model";
import { loadBrandVoice, loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { saveReviewSnapshots } from "@/server/reputation/review-store";
import { GBP_REVIEWS_SYNC_JOB } from "@/server/reputation/schedule-policy";

export { GBP_REVIEWS_SYNC_JOB };

/** Apply an approved review reply through the provider. */
export const GBP_REVIEW_APPLY_JOB = "gbp.review.apply";
/** Delayed read-back that the reply is visible on the listing. */
export const GBP_REVIEW_VERIFY_JOB = "gbp.review.verify";
/** Delete an owner reply from the listing (owner requested from Agent activity). */
export const GBP_REVIEW_DELETE_JOB = "gbp.review.delete";

const VERIFY_DELAY_MS = 10 * 60 * 1000;
const VERIFY_MAX_ATTEMPTS = 4;

const syncSchema = z.object({
  businessId: z.string().min(1),
});

const actionSchema = z.object({
  actionId: z.string().min(1),
});

/**
 * `gbp.reviews.sync`: list reviews for the linked listing; for each unanswered
 * review, upsert a recommendation + AWAITING_APPROVAL action. When the LLM is
 * configured the Reputation Agent drafts the reply; otherwise a short owner
 * stub is left for the owner to write (owner-governed path still works).
 */
export async function handleGbpReviewsSync(payload: unknown): Promise<void> {
  const parsed = syncSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");

  const target = await loadGbpTarget(parsed.data.businessId);
  if (!target) return;
  // An unverified listing is paused: Google features wait until it is verified.
  if (!(await googleAccess(parsed.data.businessId)).allowed) return;

  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    throw new PermanentJobError(`GBP unavailable: ${ready.unavailable}`);
  }
  if (ready.provider.capabilities().reviews !== "supported") {
    throw new PermanentJobError("This GBP backend cannot list reviews");
  }

  const business = await loadBusinessSnapshot(parsed.data.businessId);
  if (!business) throw new PermanentJobError("Business not found");

  // Refresh placeId when the provider returns it (write-a-review links).
  try {
    const locations = await ready.provider.listLocations({
      organizationId: target.organizationId,
    });
    const matched = locations.find(
      (location) => location.resourceName === ready.resourceName
    );
    if (matched?.placeId) {
      await prisma.channelProfile.updateMany({
        where: {
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "CONNECTED",
          externalId: target.externalRef,
        },
        data: { placeId: matched.placeId, lastCheckedAt: new Date() },
      });
    }
  } catch (error) {
    console.error("reputation placeId refresh failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }

  let reviews;
  try {
    reviews = await ready.provider.listReviews(
      { organizationId: target.organizationId },
      ready.resourceName
    );
  } catch (error) {
    if (error instanceof GbpError) {
      throw new RetryJobError(error.message, 60);
    }
    throw error;
  }

  // History for ratings / reply-time analytics. Must not block drafting replies,
  // so a failure here is logged by error name and the sync carries on.
  try {
    await saveReviewSnapshots({
      businessId: business.id,
      reviews,
      isTestData: isTestBackendExternalId(target.externalRef),
    });
  } catch (error) {
    console.error("review snapshot save failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }

  const unanswered = reviews.filter((review) => !review.replyComment);
  const awaitingIds: string[] = [];
  // One rule per star rating (ADR 0029); with none saved they mirror today's switch.
  const rules = await loadReviewReplyRules(business.id);
  const voice = await loadBrandVoice(business.id);
  // Replies already on Google (newest first) plus the drafts made in this pass, so the new ones differ.
  // Read from the same Google list, so no reply text is stored for this.
  const earlierReplies: string[] = reviews
    .filter((review): review is typeof review & { replyComment: string } => Boolean(review.replyComment))
    .sort((a, b) => (b.replyUpdateTime ?? "").localeCompare(a.replyUpdateTime ?? ""))
    .slice(0, 8)
    .map((review) => review.replyComment);

  // Reviews that already have a reply card need no new draft (this used to ask the AI again every
  // pass and throw the answer away). A card still waiting is handed to auto-approve again below.
  const actionKeyOf = (reviewId: string) => `gbp.review.reply:${business.id}:${reviewId}`;
  const existingActions = await prisma.action.findMany({
    where: { businessId: business.id, idempotencyKey: { in: unanswered.map((r) => actionKeyOf(r.reviewId)) } },
    select: { id: true, idempotencyKey: true, status: true },
  });
  const existingByKey = new Map(existingActions.map((action) => [action.idempotencyKey, action]));
  for (const action of existingActions) {
    if (action.status === "AWAITING_APPROVAL") awaitingIds.push(action.id);
  }
  const needDraft = unanswered.filter((review) => {
    const existing = existingByKey.get(actionKeyOf(review.reviewId));
    return (!existing || existing.status === "FAILED") && ruleForStars(rules, review.starRating).mode !== "IGNORE";
  });

  // Backlog drip: new reviews are all drafted now; old ones only up to the day's quota, newest first.
  const now = new Date();
  const backlogToday = await prisma.action.count({
    where: {
      businessId: business.id,
      type: "GBP_REVIEW_REPLY",
      createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
      payload: { path: ["backlog"], equals: true },
    },
  });
  const plan = planReviewDrafts({ reviews: needDraft, backlogToday, now });

  for (const review of plan.draft) {
    const key = `gbp.review.reply:${review.reviewId}`;
    const rule = ruleForStars(rules, review.starRating);
    // IGNORE (4-5 stars only, enforced when the rules are read): no draft and no
    // action, so nothing is sent or queued for this review.
    if (rule.mode === "IGNORE") continue;

    // The words used when no AI draft can be made: by name and by rating, so two cards never read as one.
    let reply = stubReply(review.reviewerDisplayName, review.starRating);
    let proposedBy: "agent" | "owner" = "owner";
    // A stub is never sent without a tap; only an AI draft or the template can be.
    let replySource: ReplySource = "stub";
    let tooSimilar = false;
    let meaning: Partial<Pick<ReviewReplyPayload, "language" | "reviewEnglish" | "replyEnglish" | "holdReason">> = {};

    // "Use my template": the owner's own saved reply, if it still exists for this business.
    if (rule.mode === "TEMPLATE" && rule.templateId) {
      const template = await prisma.replyTemplate.findFirst({
        where: { id: rule.templateId, businessId: business.id },
        select: { body: true },
      });
      if (template) {
        reply = template.body;
        replySource = "template";
        // A saved template in another script does not answer the customer in their language, so it waits.
        const wrote = detectLanguage(originalReviewText(review.comment ?? ""));
        if (wrote.script !== "Latin" && replyInWrongLanguage(wrote, template.body)) {
          meaning = { language: wrote.name, holdReason: "language" };
        }
      }
    }

    if (replySource === "stub") {
      try {
        const drafted = await draftReviewReply({
          business,
          review,
          tone: rule.tone,
          voice,
          // A copy: this list grows as drafts are made, and each call should see only what came before it.
          earlierReplies: [...earlierReplies],
        });
        reply = drafted.reply;
        proposedBy = "agent";
        replySource = "ai";
        tooSimilar = drafted.tooSimilar === true;
        meaning = {
          ...(drafted.language && drafted.language !== "English" ? { language: drafted.language } : {}),
          ...(drafted.reviewEnglish ? { reviewEnglish: drafted.reviewEnglish } : {}),
          ...(drafted.replyEnglish ? { replyEnglish: drafted.replyEnglish } : {}),
          ...(drafted.holdReason ? { holdReason: drafted.holdReason } : {}),
        };
        earlierReplies.unshift(drafted.reply);
      } catch (error) {
        if (!(error instanceof LlmNotConfiguredError || error instanceof LlmLimitError)) {
          console.error("reputation draft failed", {
            error: error instanceof Error ? error.name : "UnknownError",
            // The gateway writes these itself (an HTTP status, "timed out"): no review text or key in them.
            reason: error instanceof LlmError ? error.message : undefined,
          });
        }
        // Keep a stub so the owner can still write and approve without the agent.
      }
    }

    const actionPayload = reviewReplyPayloadSchema.parse({
      reviewName: review.name,
      reviewId: review.reviewId,
      starRating: review.starRating,
      reviewComment: review.comment,
      reviewerDisplayName: review.reviewerDisplayName,
      reply,
      proposedBy,
      replySource,
      ...(tooSimilar ? { tooSimilar } : {}),
      ...meaning,
      ...(isBacklog(review.createTime, now) ? { backlog: true } : {}),
    });

    const linked = parseGbpExternalId(target.externalRef);
    const externalRef = linked
      ? `${linked.provider}:${review.name}`
      : review.name;

    const actionId = await prisma.$transaction(async (tx) => {
      const recommendation = await tx.recommendation.upsert({
        where: {
          businessId_key: { businessId: business.id, key },
        },
        create: {
          businessId: business.id,
          key,
          title: `Reply to ${review.reviewerDisplayName ?? "a customer"}'s review`,
          detail:
            review.comment?.slice(0, 280) ??
            `${review.starRating ?? "?"}-star review with no written comment`,
          severity: (review.starRating ?? 5) <= 2 ? "HIGH" : "MEDIUM",
          status: "OPEN",
          evidenceLevel: isTestBackendExternalId(target.externalRef)
            ? "CANONICAL"
            : "CONNECTED",
        },
        update: {
          status: "OPEN",
          title: `Reply to ${review.reviewerDisplayName ?? "a customer"}'s review`,
          detail:
            review.comment?.slice(0, 280) ??
            `${review.starRating ?? "?"}-star review with no written comment`,
        },
        select: { id: true },
      });

      const idempotencyKey = `gbp.review.reply:${business.id}:${review.reviewId}`;
      const existing = await tx.action.findUnique({
        where: { idempotencyKey },
        select: { id: true, status: true },
      });
      if (
        existing &&
        (existing.status === "AWAITING_APPROVAL" ||
          existing.status === "APPROVED" ||
          existing.status === "RUNNING" ||
          existing.status === "SUBMITTED")
      ) {
        return existing.status === "AWAITING_APPROVAL" ? existing.id : null;
      }
      if (existing?.status === "VERIFIED" || existing?.status === "DISMISSED") {
        return null;
      }

      if (existing) {
        await tx.action.update({
          where: { id: existing.id },
          data: {
            status: "AWAITING_APPROVAL",
            payload: actionPayload,
            approvedPayload: Prisma.DbNull,
            approvedAt: null,
            approvedById: null,
            autoApproved: false,
            lastError: null,
            recommendationId: recommendation.id,
          },
        });
        return existing.id;
      }

      const created = await tx.action.create({
        data: {
          businessId: business.id,
          recommendationId: recommendation.id,
          type: "GBP_REVIEW_REPLY",
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "AWAITING_APPROVAL",
          idempotencyKey,
          externalRef,
          payload: actionPayload,
        },
        select: { id: true },
      });
      return created.id;
    });

    if (actionId) awaitingIds.push(actionId);
  }

  await maybeAutoApproveActions(business.id, awaitingIds);
  // Auto-approve only wakes Redis; kick the in-process runner like human approve.
  kickJobs();

  await prisma.business.update({
    where: { id: business.id },
    data: { lastReviewsSyncAt: new Date() },
  });
}

/**
 * `gbp.review.apply`: send the frozen approved reply through the provider.
 * SUBMITTED and the delayed verify job are one transaction.
 */
export async function handleGbpReviewApply(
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
  if (!claimed) {
    // Stale RUNNING reclaim is handled like profile apply: only APPROVED is claimed.
    return;
  }

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      type: true,
      attempts: true,
      approvedPayload: true,
      // Proposal holds the reviewer's name, which category packs forbid in replies.
      payload: true,
      externalRef: true,
      business: { select: { organizationId: true, category: true } },
    },
  });
  if (!action || action.type !== "GBP_REVIEW_REPLY") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This action is not a review reply",
    });
    return;
  }

  const approved = approvedReviewReplySchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Approved reply was missing or invalid",
    });
    return;
  }

  const ready = await resolveGbp(
    action.business.organizationId,
    // externalRef is provider:accounts/.../reviews/... — resolveGbp needs listing.
    // Prefer the linked listing from the business; fall back to stripping review.
    await listingExternalRefForReviewAction(actionId)
  );
  if ("unavailable" in ready) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: `Cannot reply: ${ready.unavailable}`,
    });
    return;
  }
  if (ready.provider.capabilities().reviewReplies !== "supported") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This GBP backend cannot reply to reviews",
    });
    return;
  }

  const listingBlock = await listingWriteBlockReason(
    await listingExternalRefForReviewAction(actionId)
  );
  if (listingBlock) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: listingBlock,
    });
    return;
  }

  const proposal = reviewReplyPayloadSchema.safeParse(action.payload);
  const guard = runReplyGuardrails({
    text: approved.data.reply,
    pack: guardrailPackFor(action.business.category),
    reviewerName: proposal.success ? proposal.data.reviewerDisplayName : null,
  });
  if (!guard.ok) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Reply blocked by FoundNearBy checks before send",
    });
    return;
  }
  assertReplyPassed(guard, approved.data.reply);

  try {
    await ready.provider.replyToReview(
      { organizationId: action.business.organizationId },
      approved.data.reviewName,
      approved.data.reply
    );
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
      { submittedAt: new Date(), lastError: null },
      tx
    );
    if (!moved) return null;
    return enqueueJobIn(tx, {
      type: GBP_REVIEW_VERIFY_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_REVIEW_VERIFY_JOB}:${actionId}:${action.attempts}`,
      runAt: new Date(Date.now() + VERIFY_DELAY_MS),
      maxAttempts: VERIFY_MAX_ATTEMPTS,
    });
  });
  if (!queued) return;
  await wakeJob(queued);

  await confirmReviewReply(
    actionId,
    action.business.organizationId,
    approved.data.reviewName,
    approved.data.reply
  );
}

/**
 * `gbp.review.delete`: remove the reply on Google, then settle the action as
 * DISMISSED + owner-acknowledged. Only runs from SUBMITTED or VERIFIED.
 */
export async function handleGbpReviewDelete(payload: unknown): Promise<void> {
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { actionId } = parsed.data;

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      type: true,
      status: true,
      attempts: true,
      approvedPayload: true,
      business: { select: { organizationId: true } },
    },
  });
  if (!action || action.type !== "GBP_REVIEW_REPLY") {
    throw new PermanentJobError("Not a review reply action");
  }
  if (action.status !== "SUBMITTED" && action.status !== "VERIFIED") {
    return;
  }

  const approved = approvedReviewReplySchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    throw new PermanentJobError("Approved reply was missing or invalid");
  }

  const listingRef = await listingExternalRefForReviewAction(actionId);
  const ready = await resolveGbp(
    action.business.organizationId,
    listingRef
  );
  if ("unavailable" in ready) {
    throw new RetryJobError(`Cannot delete reply: ${ready.unavailable}`, 60);
  }
  if (ready.provider.capabilities().reviewReplies !== "supported") {
    throw new PermanentJobError("This GBP backend cannot delete review replies");
  }

  const listingBlock = await listingWriteBlockReason(listingRef);
  if (listingBlock) {
    throw new PermanentJobError(listingBlock);
  }

  try {
    await ready.provider.deleteReviewReply(
      { organizationId: action.business.organizationId },
      approved.data.reviewName
    );
  } catch (error) {
    if (error instanceof GbpError) {
      throw new RetryJobError(error.message, 60);
    }
    throw error;
  }

  // Confirm the reply is gone before claiming success.
  try {
    const reviews = await ready.provider.listReviews(
      { organizationId: action.business.organizationId },
      ready.resourceName
    );
    const match = reviews.find((r) => r.name === approved.data.reviewName);
    if (match?.replyComment) {
      throw new RetryJobError("Reply still present after delete", 60);
    }
  } catch (error) {
    if (error instanceof RetryJobError) throw error;
    throw new RetryJobError("Could not confirm reply delete", 60);
  }

  const from = action.status;
  await transitionAction(actionId, from, "DISMISSED", {
    lastError: "Owner deleted the reply on the Google profile",
    ownerAcknowledgedAt: new Date(),
  });
}

/**
 * `gbp.review.verify`: re-list reviews and mark VERIFIED when our reply is present.
 */
export async function handleGbpReviewVerify(payload: unknown): Promise<void> {
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");

  const action = await prisma.action.findUnique({
    where: { id: parsed.data.actionId },
    select: {
      id: true,
      status: true,
      approvedPayload: true,
      recommendationId: true,
      business: { select: { organizationId: true, id: true } },
    },
  });
  if (!action) return;
  if (action.status === "VERIFIED" || action.status === "FAILED") return;
  if (action.status !== "SUBMITTED") return;

  const approved = approvedReviewReplySchema.safeParse(action.approvedPayload);
  if (!approved.success) return;

  const confirmed = await confirmReviewReply(
    action.id,
    action.business.organizationId,
    approved.data.reviewName,
    approved.data.reply
  );
  if (confirmed) return;

  // Leave SUBMITTED honestly when attempts run out (runner marks job FAILED).
}

async function confirmReviewReply(
  actionId: string,
  organizationId: string,
  reviewName: string,
  expectedReply: string
): Promise<boolean> {
  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      businessId: true,
      recommendationId: true,
      externalRef: true,
    },
  });
  if (!action) return false;

  const listingRef = await listingExternalRefForReviewAction(actionId);
  const ready = await resolveGbp(organizationId, listingRef);
  if ("unavailable" in ready) return false;
  if (ready.provider.capabilities().reviews !== "supported") return false;

  try {
    const reviews = await ready.provider.listReviews(
      { organizationId },
      ready.resourceName
    );
    const match = reviews.find((r) => r.name === reviewName);
    if (!match?.replyComment) return false;
    if (match.replyComment.trim() !== expectedReply.trim()) return false;
  } catch {
    return false;
  }

  const moved = await transitionAction(actionId, "SUBMITTED", "VERIFIED", {
    verifiedAt: new Date(),
    lastError: null,
  });
  if (!moved) return false;

  await prisma.recommendation.update({
    where: { id: action.recommendationId },
    data: { status: "RESOLVED" },
  });
  return true;
}

/**
 * Map a review action's externalRef to the listing id `resolveGbp` expects.
 * Review rows store `provider:accounts/.../reviews/...`; GBP target is
 * `provider:locations/...`.
 */
async function listingExternalRefForReviewAction(
  actionId: string
): Promise<string> {
  const row = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      businessId: true,
      externalRef: true,
    },
  });
  if (!row) throw new PermanentJobError("Action not found");

  const target = await loadGbpTarget(row.businessId);
  if (target) return target.externalRef;

  // Last resort: strip /reviews/... from a full review resource name.
  const parsed = parseGbpExternalId(row.externalRef);
  if (!parsed) throw new PermanentJobError("Invalid review external ref");
  const locationTail = parsed.resourceName.match(
    /^(accounts\/[\w-]+\/locations\/[\w-]+)/
  );
  if (locationTail) {
    const locOnly = locationTail[1].match(/(locations\/[\w-]+)$/);
    if (locOnly) return `${parsed.provider}:${locOnly[1]}`;
  }
  throw new PermanentJobError("Could not resolve Google profile for review action");
}
