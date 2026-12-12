import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { transitionAction } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { listingWriteBlockReason } from "@/server/channels/gbp/listing-verification";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  PermanentJobError,
  RetryJobError,
  type JobContext,
} from "@/server/jobs/types";
import { findSameLink, isOffered, shouldBePreferred } from "@/server/placeactions/model";
import { approvedPlaceActionSchema } from "@/server/placeactions/payload";

/** Add an approved booking or ordering link through the provider. */
export const GBP_PLACE_ACTION_APPLY_JOB = "gbp.placeaction.apply";
/** Read the links back and confirm the new one is there. */
export const GBP_PLACE_ACTION_VERIFY_JOB = "gbp.placeaction.verify";

const VERIFY_DELAY_MS = 5_000;
const VERIFY_MAX_ATTEMPTS = 6;

const actionSchema = z.object({ actionId: z.string().min(1) });

/**
 * `gbp.placeaction.apply`: add the approved link to the listing.
 *
 * Safe to retry: Google's create is not retried on a server error, and before sending we list the links,
 * so a link Google already accepted (the answer was lost) is recognised as done and never created twice.
 * The link type must still be one Google offers the listing at this moment (categories can change).
 */
export async function handleGbpPlaceActionApply(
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
  if (!action || action.type !== "GBP_PLACE_ACTION_LINK") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This action is not a booking or ordering link",
    });
    return;
  }

  const approved = approvedPlaceActionSchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "Approved link was missing or invalid",
    });
    return;
  }

  const target = await loadGbpTarget(action.business.id);
  if (!target) {
    await transitionAction(actionId, "RUNNING", "FAILED", { lastError: "No Google profile is linked" });
    return;
  }
  const ready = await resolveGbpRead(action.business.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: `Cannot add the link: ${ready.unavailable}`,
    });
    return;
  }
  if (ready.provider.capabilities().placeActions !== "supported") {
    await transitionAction(actionId, "RUNNING", "FAILED", {
      lastError: "This Google connection cannot add booking or ordering links",
    });
    return;
  }
  const listingBlock = await listingWriteBlockReason(target.externalRef);
  if (listingBlock) {
    await transitionAction(actionId, "RUNNING", "FAILED", { lastError: listingBlock });
    return;
  }

  const owner = { organizationId: action.business.organizationId };
  let linkName: string;
  try {
    const [offered, links] = await Promise.all([
      ready.provider.listPlaceActionTypes(owner, ready.resourceName),
      ready.provider.listPlaceActionLinks(owner, ready.resourceName),
    ]);
    const already = findSameLink(links, approved.data);
    if (already) {
      // Google already has this exact link (an earlier send whose answer was lost): treat it as added.
      linkName = already.name;
    } else if (!isOffered(offered, approved.data.placeActionType)) {
      await transitionAction(actionId, "RUNNING", "FAILED", {
        lastError: "Google no longer offers this kind of link for your Google profile",
      });
      return;
    } else {
      const created = await ready.provider.createPlaceActionLink(owner, ready.resourceName, {
        placeActionType: approved.data.placeActionType,
        uri: approved.data.uri,
        // One preferred link per type: ours only when there is no other of that type (a partner's is kept).
        isPreferred: shouldBePreferred(links, approved.data.placeActionType),
      });
      linkName = created.name;
    }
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
    await tx.action.update({
      where: { id: actionId },
      data: { approvedPayload: { ...approved.data, linkName } },
    });
    return enqueueJobIn(tx, {
      type: GBP_PLACE_ACTION_VERIFY_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_PLACE_ACTION_VERIFY_JOB}:${actionId}:${action.attempts}`,
      runAt: new Date(Date.now() + VERIFY_DELAY_MS),
      maxAttempts: VERIFY_MAX_ATTEMPTS,
    });
  });
  if (!queued) return;
  await wakeJob(queued);
}

/**
 * `gbp.placeaction.verify`: list the links again; VERIFIED once the same link (type and address, ignoring
 * a trailing slash or the case of the host) is on the listing.
 */
export async function handleGbpPlaceActionVerify(payload: unknown): Promise<void> {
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
  if (!action || action.type !== "GBP_PLACE_ACTION_LINK") return;
  if (action.status !== "SUBMITTED") return;

  const approved = approvedPlaceActionSchema.safeParse(action.approvedPayload);
  if (!approved.success) {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "Missing link details for the read-back",
    });
    return;
  }

  const target = await loadGbpTarget(action.business.id);
  if (!target) {
    await transitionAction(actionId, "SUBMITTED", "FAILED", { lastError: "No Google profile is linked" });
    return;
  }
  const ready = await resolveGbpRead(action.business.organizationId, target.externalRef);
  if ("unavailable" in ready) throw new RetryJobError(ready.unavailable, 60);
  if (ready.provider.capabilities().placeActions !== "supported") {
    await transitionAction(actionId, "SUBMITTED", "FAILED", {
      lastError: "This Google connection cannot read booking or ordering links",
    });
    return;
  }

  try {
    const links = await ready.provider.listPlaceActionLinks(
      { organizationId: action.business.organizationId },
      ready.resourceName
    );
    if (!findSameLink(links, approved.data)) {
      throw new RetryJobError("Link not visible yet", 30);
    }
    await transitionAction(actionId, "SUBMITTED", "VERIFIED", { verifiedAt: new Date(), lastError: null });
  } catch (error) {
    if (error instanceof RetryJobError) throw error;
    if (error instanceof GbpError) throw new RetryJobError(error.message, 60);
    throw error;
  }
}
