import "server-only";

import { prisma } from "@/lib/prisma";
import { transitionAction } from "@/server/actions/store";
import { kickJobs } from "@/server/jobs/kick";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import { WEBSITE_BUILD_APPLY_JOB } from "@/server/website/jobs";
import { cleanInstructions, websitePayloadSchema } from "@/server/website/payload";

export type ApproveWebsiteResult = { ok: true } | { ok: false; error: string };

/**
 * Approve one website build and queue it. The owner's decision (a tap on Approve, or their own "Generate" click)
 * is the consent for the first build and publish (ADR 0027 covers Google writes; this is not one, but it spends AI
 * credits and publishes a public page, so it is never auto-approved). What is frozen is the request, not the
 * business details: those are read fresh when the build runs.
 *
 * `from: "FAILED"` is a retry with the request already approved (no new note). Tenant-scoped: the action must
 * belong to `businessId`, and a double tap moves nothing the second time.
 */
export async function approveWebsiteBuild(args: {
  actionId: string;
  businessId: string;
  userId: string;
  from?: "AWAITING_APPROVAL" | "FAILED";
  /** The note typed on the approval card; empty keeps the one in the proposal. */
  instructions?: unknown;
}): Promise<ApproveWebsiteResult> {
  const from = args.from ?? "AWAITING_APPROVAL";
  const action = await prisma.action.findFirst({
    where: { id: args.actionId, businessId: args.businessId, type: "WEBSITE_GENERATE" },
    select: { status: true, attempts: true, payload: true, approvedPayload: true },
  });
  if (!action) return { ok: false, error: "We could not find that website request." };
  if (action.status !== from) return { ok: true };

  let data: Parameters<typeof transitionAction>[3];
  if (from === "FAILED") {
    data = { lastError: null };
  } else {
    const proposal = websitePayloadSchema.safeParse(action.payload);
    if (!proposal.success) return { ok: false, error: "That website request is not valid any more." };
    data = {
      approvedPayload: { ...proposal.data, instructions: cleanInstructions(args.instructions) ?? proposal.data.instructions },
      approvedById: args.userId,
      approvedAt: new Date(),
      lastError: null,
    };
  }

  const queued = await prisma.$transaction(async (tx) => {
    const moved = await transitionAction(args.actionId, from, "APPROVED", data, tx);
    if (!moved) return null;
    return enqueueJobIn(tx, {
      type: WEBSITE_BUILD_APPLY_JOB,
      payload: { actionId: args.actionId },
      idempotencyKey: `${WEBSITE_BUILD_APPLY_JOB}:${args.actionId}:${action.attempts}`,
      maxAttempts: 3,
    });
  });
  if (queued) {
    await wakeJob(queued);
    kickJobs();
  }
  return { ok: true };
}
