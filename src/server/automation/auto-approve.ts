import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { transitionAction } from "@/server/actions/store";
import { approvalsLeft } from "@/server/billing/entitlement";
import { guardrailPackFor, runReplyGuardrails } from "@/server/guardrails";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  approvedReviewReplySchema,
  reviewReplyPayloadSchema,
} from "@/server/reputation/payload";
import {
  replySourceOf,
  ruleForStars,
  sendsWithoutTap,
  sourceMatchesRule,
} from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";

/** Job type string — avoid importing handler modules (circular with kick/jobs). */
const GBP_REVIEW_APPLY_JOB = "gbp.review.apply";

/**
 * Approve one awaiting action via policy and enqueue its apply job in the same
 * transaction as human approve. Returns whether this call made the move.
 * Never trusts the client — only called from server jobs after policy check.
 */
async function policyApproveAndQueue(input: {
  actionId: string;
  attempts: number;
  jobType: string;
  approvedPayload: Prisma.InputJsonValue;
  /** Delay the apply job until then (a scheduled post). */
  runAt?: Date;
}): Promise<boolean> {
  const queued = await prisma.$transaction(async (tx) => {
    const moved = await transitionAction(
      input.actionId,
      "AWAITING_APPROVAL",
      "APPROVED",
      {
        approvedPayload: input.approvedPayload,
        approvedById: null,
        approvedAt: new Date(),
        autoApproved: true,
        lastError: null,
      },
      tx
    );
    if (!moved) return null;
    return enqueueJobIn(tx, {
      type: input.jobType,
      payload: { actionId: input.actionId },
      idempotencyKey: `${input.jobType}:${input.actionId}:${input.attempts}`,
      maxAttempts: 4,
      runAt: input.runAt,
    });
  });
  if (!queued) return false;
  // Wake the worker only — callers may kick in-process runners after the batch
  // so this module never imports kick/handlers (circular with gbp-jobs).
  await wakeJob(queued);
  return true;
}

/**
 * For each newly created action id, if the business policy says AUTO_APPROVE
 * for that type, freeze the proposal payload and enqueue apply. Idempotent:
 * already-approved or missing rows are skipped. Failures on one id do not
 * block the others.
 *
 * Only review replies can ever be approved here, and only as the per-star rules
 * say (ADR 0029): 4-5 stars, with the AI draft (AI automatic) or the owner's own
 * template (template mode), never a generic stub, never a reply created before the
 * rules were last changed (so switching a rule on does not publish an old backlog),
 * and only if the text passes the guardrails. 1-3 star and unrated replies never
 * auto-send. Critical changes (profile fields including categories and services,
 * posts, photos) always wait for the owner (ADR 0027).
 */
export async function maybeAutoApproveActions(
  businessId: string,
  actionIds: readonly string[]
): Promise<{ approved: number }> {
  if (actionIds.length === 0) return { approved: 0 };

  // Real Google refuses public writes until the listing is verified — leave
  // drafts awaiting so the owner sees the verify banner instead of FAILED spam.
  const listingGate = await readListingVerificationGate(businessId);
  if (listingGate.blocked) return { approved: 0 };

  const [rules, business, rows] = await Promise.all([
    loadReviewReplyRules(businessId),
    prisma.business.findUnique({
      where: { id: businessId },
      select: { category: true },
    }),
    prisma.action.findMany({
      where: {
        id: { in: [...actionIds] },
        businessId,
        status: "AWAITING_APPROVAL",
      },
      select: {
        id: true,
        type: true,
        payload: true,
        attempts: true,
        createdAt: true,
      },
    }),
  ]);
  // Unattended sends use the same category rules as an owner's approval.
  const pack = guardrailPackFor(business?.category);

  // Automatic sends stop at the same free limit as owner approvals.
  const allowed = await approvalsLeft(businessId);
  let approved = 0;
  for (const row of rows) {
    if (approved >= allowed) break;
    // Review replies are the only automatable type (ADR 0027); everything else waits.
    if (row.type !== "GBP_REVIEW_REPLY") continue;

    try {
      const proposal = reviewReplyPayloadSchema.safeParse(row.payload);
      if (!proposal.success) continue;
      const stars = proposal.data.starRating;
      const rule = ruleForStars(rules, stars);
      // 1-3 star and unrated replies never send without a tap (ADR 0029).
      if (!sendsWithoutTap(rule, stars)) continue;
      // Only the AI draft (AI automatic) or the owner's template (template mode):
      // a generic stub, or text from another source, waits for the owner.
      if (!sourceMatchesRule(rule, replySourceOf(proposal.data))) continue;
      // An AI draft still too like an earlier reply waits for the owner to read it.
      if (proposal.data.tooSimilar || proposal.data.holdReason) continue;
      // A reply to an old review, drafted under the daily backlog quota, waits for the owner: an
      // old backlog is never published without a tap, only the cards arrive a few a day.
      if (proposal.data.backlog) continue;
      // Saved rules apply to replies created after the owner last changed them, so
      // turning a rule on never publishes drafts that were already waiting.
      if (rules.updatedAt && row.createdAt <= rules.updatedAt) continue;
      // Fail closed: blocked copy stays awaiting human edit.
      if (
        !runReplyGuardrails({
          text: proposal.data.reply,
          pack,
          reviewerName: proposal.data.reviewerDisplayName,
        }).ok
      ) {
        continue;
      }
      const frozen = approvedReviewReplySchema.parse({
        reviewName: proposal.data.reviewName,
        reply: proposal.data.reply,
      });
      const ok = await policyApproveAndQueue({
        actionId: row.id,
        attempts: row.attempts,
        jobType: GBP_REVIEW_APPLY_JOB,
        approvedPayload: frozen,
      });
      if (ok) approved += 1;
    } catch (error) {
      console.error("automation auto-approve failed", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  return { approved };
}
