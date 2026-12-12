import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { approvedAttributesProblem } from "@/server/actions/attribute-change";
import {
  attributeChangeIsOnGoogle,
  parseAttributeValue,
  parseAttributesCurrentFull,
  toAttributePatch,
  touchedAttributeChanged,
} from "@/server/actions/attribute-payload";
import {
  detectGbpSuggestions,
  recommendationKey,
  remoteCategoryValue,
  remoteMatches,
} from "@/server/actions/gbp-diff";
import {
  errorLabel,
  isTransientGbpFailure,
  loadGbpTarget,
  readRemoteContact,
  readRemoteListing,
  resolveGbp,
  type GbpReady,
} from "@/server/actions/gbp-target";
import {
  approvedPayloadSchema,
  gbpActionPayloadSchema,
  GBP_DETECTABLE_FIELDS,
  parseCategoryValue,
  parseServiceValue,
  type ApprovedPayload,
  toLocationPatch,
} from "@/server/actions/payload";
import { isInAppField } from "@/server/actions/profile-field-build";
import { saveSuggestions, transitionAction } from "@/server/actions/store";
import { checkWriteOrder } from "@/server/actions/write-order";
import { loadBusinessSnapshot } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import {
  listingWriteBlockReason,
  persistListingVerification,
} from "@/server/channels/gbp/listing-verification";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { maybeAutoApproveActions } from "@/server/automation/auto-approve";
import { draftProfileDescription } from "@/server/gbp-agent/draft-description";
import { recordListingChanges } from "@/server/guard/record";
import { syncWorkingCopy, type SyncChange } from "@/server/guard/sync-copy";
import { guardrailPackFor } from "@/server/guardrails/packs";
import { loadOpenDescriptionActionId, prepareWeeklyImprovements } from "@/server/improvements/weekly";
import { runOptimizationScan } from "@/server/optimization/scan";
import { checkServiceDescription } from "@/server/guardrails/service-description";
import type { GuardrailPack } from "@/server/guardrails/types";
import { loadOpenServicesActionId } from "@/server/actions/open-proposals";
import { GOOGLE_UPDATE_DELAY_MS } from "@/server/channels/gbp/timing";
import { pruneFixChecksAfterScan } from "@/server/optimization/fix-check-store";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  PermanentJobError,
  RetryJobError,
  type JobContext,
} from "@/server/jobs/types";

/** Ask the GBP Agent for a description draft; null when LLM is off or fails. */
async function tryDraftProfileDescription(
  businessId: string
): Promise<string | null> {
  const business = await loadBusinessSnapshot(businessId);
  if (!business) return null;
  return draftProfileDescription(business);
}

/** Job type: compare the profile with the connected listing (registered in `jobs/handlers.ts`). */
export const GBP_DETECT_JOB = "gbp.detect";
/** Job type: send one owner-approved change to Google. */
export const GBP_APPLY_JOB = "gbp.apply";
/** Job type: re-read the listing to confirm a submitted change. */
export const GBP_VERIFY_JOB = "gbp.verify";

/** How long to wait before re-reading a listing that did not show the change yet. */
const VERIFY_DELAY_MS = GOOGLE_UPDATE_DELAY_MS;
const VERIFY_MAX_ATTEMPTS = 4;
/** How long to wait for an earlier change to the same field to finish sending. */
const ORDER_RETRY_MS = 30 * 1000;
/** Matches the job queue lock window (jobs/store.ts). */
const STALE_RUNNING_MS = 5 * 60 * 1000;

const detectPayload = z.object({ businessId: z.string().min(1) });
const actionPayload = z.object({ actionId: z.string().min(1) });

/** A malformed payload can never succeed, so it must not be retried. */
function parsePayload<T>(schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  return parsed.data;
}

/** Owner-readable reason when Google cannot be reached right now. */
const UNAVAILABLE_MESSAGE = {
  provider_off: "Google Business Profile is not set up for this app.",
  provider_changed: "The Google connection changed. Re-import your Google profile.",
  write_unsupported: "This Google connection cannot update Google profiles.",
  not_connected: "Google is not connected. Reconnect it, then retry.",
} as const;

/**
 * `gbp.detect` (the sync): read the connected listing, let the change guard record
 * what changed on Google, then REFRESH our working copy from Google (ADR 0031:
 * Google leads, on conflict Google wins). It no longer proposes pushing the copy back
 * to Google; it only proposes adding the owner's own services Google lacks, and an
 * AI-drafted description when Google has none. Read-only against Google; it writes
 * only our own database, so it is safe to run any time and to retry.
 */
export async function handleGbpDetect(payload: unknown): Promise<void> {
  const { businessId } = parsePayload(detectPayload, payload);
  await detectAndSync(businessId);
  // Then rescan the listing for the Home score and tasks. It runs on every exit of the check
  // above (also when there is nothing to compare) and never fails the job.
  const scan = await runOptimizationScan(businessId);
  // "I've done this" requests: drop the ones whose fix now passes (or is a day old).
  await pruneFixChecksAfterScan(businessId, scan);
  // And, once a week when autopilot is on, prepare what the score says is weak for the owner's OK.
  await prepareWeeklyImprovements(businessId, scan);
}

async function detectAndSync(businessId: string): Promise<void> {
  const target = await loadGbpTarget(businessId);
  if (!target) return;

  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) return;

  let listing;
  try {
    listing = await readRemoteListing(ready, target.organizationId);
  } catch (error) {
    if (isTransientGbpFailure(error)) throw error;
    console.error("gbp.detect: Google read failed", { error: errorLabel(error) });
    return;
  }
  // The listing is gone from the owner's account: nothing safe to compare.
  if (!listing) return;
  const { remote } = listing;

  // Profile change guard (ADR 0028): note what changed on Google since the last
  // look. It must never break the profile sync, so a failure (for example a
  // database without the guard tables yet) is logged and skipped.
  let guardChanges: SyncChange[] = [];
  try {
    const recorded = await recordListingChanges({
      businessId,
      externalRef: target.externalRef,
      location: listing.location,
      remote,
    });
    guardChanges = recorded.changes;
  } catch (error) {
    console.error("gbp.detect: change guard failed", { error: errorLabel(error) });
  }

  // Keep listing verification honest for write gates (posts, replies, profile).
  await persistListingVerification({
    externalId: target.externalRef,
    verification: remote.verification,
    placeId: remote.placeId,
  });

  // Refresh our working copy from what Google shows (ADR 0031). Writes only our database.
  // A failure is logged and skipped: the copy is then stale, so nothing below may push it.
  let copySynced = true;
  try {
    await syncWorkingCopy({ businessId, location: listing.location, changes: guardChanges });
  } catch (error) {
    copySynced = false;
    console.error("gbp.detect: working copy sync failed", { error: errorLabel(error) });
  }
  const canonical = (copySynced ? await loadGbpTarget(businessId) : null)?.canonical ?? target.canonical;

  // Only the owner's own services Google lacks are still proposed; everything else the copy
  // holds now matches Google, so "make Google match your profile" proposals are gone.
  // An unverified listing cannot publish anything, so nothing is proposed and no model call is
  // spent on drafting: the listing read, the guard and the copy sync above are all that run.
  const paused = !(await googleAccess(businessId)).allowed;
  let suggestions = paused
    ? []
    : detectGbpSuggestions(canonical, remote).filter(
        (suggestion) => suggestion.field === "services"
      );

  // At most ONE description proposal is open at a time, whichever drafter made it.
  const openDescriptionId = await loadOpenDescriptionActionId(businessId);

  // GBP Agent: draft a description when the listing has none (owner still approves).
  if (!paused && !canonical.description && !openDescriptionId) {
    const drafted = await tryDraftProfileDescription(businessId);
    if (drafted) {
      suggestions = [
        ...suggestions.filter((s) => s.field !== "description"),
        {
          field: "description",
          value: drafted,
          current: remote.description,
          title: "Add a description on Google",
          detail: remote.description
            ? "An agent drafted a description from your profile. Review before sending."
            : "Your Google profile has no description. An agent drafted one from your profile facts.",
          severity: "MEDIUM",
        },
      ];
    }
  }

  // A description rewrite FoundNearBy prepared (and the owner has not decided on) must not be closed
  // by this run just because detection itself proposes no description: leave the field out of
  // what this run "checked" while one is open.
  // The same goes for a prepared services proposal ("choose the services you offer"): detection proposes only the
  // owner's OWN missing services, so with none of their own it finds nothing and would close the prepared one.
  const openServicesId = await loadOpenServicesActionId(businessId);
  // Phone, website and opening hours are changed by the owner in the app (ADR 0042) and are never proposed by this
  // run, so they are not "checked" either: counting them would close the owner's own change just because detection
  // itself proposes nothing for them.
  const checkedFields = GBP_DETECTABLE_FIELDS.filter(
    (field) =>
      !isInAppField(field) &&
      !(field === "description" && openDescriptionId) &&
      !(field === "services" && openServicesId)
  );
  const { createdIds } = await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    checkedFields,
    suggestions,
  });
  await maybeAutoApproveActions(businessId, createdIds);
}

/**
 * Why a category write must not go out, or null when it is safe. A category
 * write replaces the WHOLE block (Google refuses either half alone), so it must
 * start from what Google shows now:
 *  - if the listing's categories are no longer what the owner saw when the
 *    change was proposed, sending our full set would silently undo their edit;
 *  - this flow never changes the primary category. A primary change needs its
 *    own explicit confirmation (ADR 0025), so a different primary is refused.
 */
async function categoryWriteRefusal(
  organizationId: string,
  ready: GbpReady,
  approvedValue: string,
  proposalPayload: unknown
): Promise<string | null> {
  const approvedSet = parseCategoryValue(approvedValue);
  const proposal = gbpActionPayloadSchema.safeParse(proposalPayload);
  if (!approvedSet || !proposal.success || !proposal.data.current) {
    return "The category change could not be read. Start again from your profile.";
  }
  let remote;
  try {
    remote = await readRemoteContact(ready, organizationId);
  } catch (error) {
    if (isTransientGbpFailure(error)) throw error;
    return "Could not read your Google categories. Try again later.";
  }
  if (!remote?.categories.primary) {
    return "Your Google profile has no primary category to build on.";
  }
  const seen = remoteCategoryValue(remote);
  const proposedFrom = parseCategoryValue(proposal.data.current);
  const nowSet = seen ? parseCategoryValue(seen) : null;
  const sameAsProposed =
    proposedFrom &&
    nowSet &&
    proposedFrom.primary.id === nowSet.primary.id &&
    proposedFrom.additional.length === nowSet.additional.length &&
    proposedFrom.additional.every((c) => nowSet.additional.some((n) => n.id === c.id));
  if (!sameAsProposed) {
    return "Your Google categories changed since this was proposed. Review them and try again.";
  }
  if (approvedSet.primary.id !== remote.categories.primary.id) {
    return "Changing the main category needs its own confirmation. Nothing was sent.";
  }
  return null;
}

/**
 * Why a services write must not go out, or null when it is safe. The write
 * itself is add-only and re-reads the list right before sending, so it cannot
 * overwrite what the owner changed on Google; what can still go wrong is the
 * listing no longer being allowed to edit services, or having no main category
 * to file a free-form service under (ADR 0026).
 */
async function serviceWriteRefusal(
  organizationId: string,
  ready: GbpReady,
  approvedValue: string,
  pack: GuardrailPack
): Promise<string | null> {
  // The same description checks as at approval, so text that slipped past (or a
  // rule added since) never reaches Google.
  const services = parseServiceValue(approvedValue);
  if (!services) return "The approved services could not be read.";
  for (const service of services.add) {
    const checked = checkServiceDescription(service.description ?? "", pack);
    if (!checked.ok) return `${service.name}: ${checked.error}`;
  }

  let remote;
  try {
    remote = await readRemoteContact(ready, organizationId);
  } catch (error) {
    if (isTransientGbpFailure(error)) throw error;
    return "Could not read your Google services. Try again later.";
  }
  if (!remote) return "That Google profile is no longer on your Google account.";
  if (remote.canModifyServices === false) {
    return "Google does not let this profile edit its services.";
  }
  if (!remote.categories.primary) {
    return "Your Google profile has no main category to file services under.";
  }
  return null;
}

/**
 * Why an attributes write must not go out, or null when it is safe (ADR 0030).
 * The write replaces each attribute in its mask as a whole, so it must start from
 * what Google shows now:
 *  - every attribute must still be allowed for the listing's category and not
 *    deprecated (Google accepts a deprecated one without saving it, so read-back
 *    could never confirm it), and every value must still fit;
 *  - if an attribute we touch was changed on Google since the owner saw it,
 *    sending ours would silently undo that edit.
 */
async function attributeWriteRefusal(
  organizationId: string,
  ready: GbpReady,
  approvedValue: string,
  proposalPayload: unknown
): Promise<string | null> {
  if (ready.provider.capabilities().attributes !== "supported") {
    return "This Google connection cannot update attributes.";
  }
  const approved = parseAttributeValue(approvedValue);
  const proposal = gbpActionPayloadSchema.safeParse(proposalPayload);
  const seenBefore =
    proposal.success && proposal.data.current
      ? parseAttributesCurrentFull(proposal.data.current)
      : null;
  if (!approved || !seenBefore) {
    return "The attribute change could not be read. Start again from your profile.";
  }

  let metas;
  let now;
  try {
    [metas, now] = await Promise.all([
      ready.provider.listAttributeMetadata({ organizationId }, ready.resourceName),
      ready.provider.getAttributes({ organizationId }, ready.resourceName),
    ]);
  } catch (error) {
    if (isTransientGbpFailure(error)) throw error;
    return "Could not read your Google attributes. Try again later.";
  }

  const notAllowed = approvedAttributesProblem(approved, metas);
  if (notAllowed) return notAllowed;

  if (touchedAttributeChanged(approved, seenBefore, now)) {
    return "Your Google attributes changed since this was proposed. Review them and try again.";
  }
  return null;
}

/** Record a failure the owner must act on. The job itself succeeded in learning that. */
async function failAction(
  actionId: string,
  from: "RUNNING" | "SUBMITTED",
  message: string
): Promise<void> {
  await transitionAction(actionId, from, "FAILED", { lastError: message });
}

/**
 * A worker that died mid-send leaves its action RUNNING forever. Re-sending is
 * safe (the write sets fixed values), so a RUNNING action untouched for longer
 * than the queue's lock window may be taken over.
 */
async function reclaimStaleRunning(actionId: string): Promise<boolean> {
  const result = await prisma.action.updateMany({
    where: {
      id: actionId,
      status: "RUNNING",
      updatedAt: { lt: new Date(Date.now() - STALE_RUNNING_MS) },
    },
    data: { attempts: { increment: 1 } },
  });
  return result.count === 1;
}

/**
 * `gbp.apply`: send ONE owner-approved value to Google through the provider.
 *
 * Only an APPROVED action is claimed (RUNNING), so a duplicate or late job is
 * a no-op, and only the exact approved snapshot is sent, never the proposal.
 * Changes to the same field are sent in approval order and a replaced change is
 * never sent (`checkWriteOrder`). On acceptance the action becomes SUBMITTED
 * together with its delayed `gbp.verify` job (one transaction, so a crash can
 * never leave a SUBMITTED action with nothing to confirm it), then we read the
 * listing back right away: VERIFIED only if Google now shows the value.
 * Transient faults re-queue the action; anything the owner must fix (reconnect,
 * rejected value) marks it FAILED with a reason.
 */
export async function handleGbpApply(
  payload: unknown,
  context: JobContext
): Promise<void> {
  const { actionId } = parsePayload(actionPayload, payload);

  const claimed =
    (await transitionAction(actionId, "APPROVED", "RUNNING", {
      incrementAttempts: true,
    })) || (await reclaimStaleRunning(actionId));
  if (!claimed) return;

  const order = await checkWriteOrder(actionId);
  if (order === "superseded") {
    await transitionAction(actionId, "RUNNING", "DISMISSED", {
      lastError: "Replaced by a newer approved change.",
    });
    return;
  }
  if (order === "blocked") {
    if (context.attempt >= context.maxAttempts) {
      await failAction(
        actionId,
        "RUNNING",
        "An earlier change was still being sent. Try again."
      );
      return;
    }
    // Back to APPROVED so the retry can claim it once the earlier change is done.
    await transitionAction(actionId, "RUNNING", "APPROVED", { lastError: null });
    throw new RetryJobError("Waiting for an earlier change to finish", ORDER_RETRY_MS);
  }

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      businessId: true,
      externalRef: true,
      attempts: true,
      payload: true,
      approvedPayload: true,
      business: { select: { organizationId: true, category: true } },
    },
  });
  const approved = approvedPayloadSchema.safeParse(action?.approvedPayload);
  if (!action || !approved.success) {
    await failAction(actionId, "RUNNING", "The approved change could not be read.");
    return;
  }

  const organizationId = action.business.organizationId;
  const ready = await resolveGbp(organizationId, action.externalRef);
  if ("unavailable" in ready) {
    await failAction(actionId, "RUNNING", UNAVAILABLE_MESSAGE[ready.unavailable]);
    return;
  }

  const blockedReason = await listingWriteBlockReason(action.externalRef);
  if (blockedReason) {
    await failAction(actionId, "RUNNING", blockedReason);
    return;
  }

  if (approved.data.field === "categories") {
    const refusal = await categoryWriteRefusal(
      organizationId,
      ready,
      approved.data.value,
      action.payload
    );
    if (refusal) {
      // Never retry: the owner must look at the current categories again.
      await failAction(actionId, "RUNNING", refusal);
      return;
    }
  }

  if (approved.data.field === "services") {
    const refusal = await serviceWriteRefusal(
      organizationId,
      ready,
      approved.data.value,
      guardrailPackFor(action.business.category)
    );
    if (refusal) {
      await failAction(actionId, "RUNNING", refusal);
      return;
    }
  }

  if (approved.data.field === "attributes") {
    const refusal = await attributeWriteRefusal(
      organizationId,
      ready,
      approved.data.value,
      action.payload
    );
    if (refusal) {
      // Never retry: the owner must look at the current attributes again.
      await failAction(actionId, "RUNNING", refusal);
      return;
    }
  }

  const attributePatch =
    approved.data.field === "attributes" ? parseAttributeValue(approved.data.value) : null;
  if (approved.data.field === "attributes" && !attributePatch) {
    await failAction(actionId, "RUNNING", "The approved attributes could not be read.");
    return;
  }

  try {
    if (attributePatch) {
      await ready.provider.updateAttributes(
        { organizationId },
        ready.resourceName,
        toAttributePatch(attributePatch)
      );
    } else {
      await ready.provider.updateLocation(
        { organizationId },
        ready.resourceName,
        toLocationPatch(approved.data)
      );
    }
  } catch (error) {
    if (isTransientGbpFailure(error) && context.attempt < context.maxAttempts) {
      // Back to APPROVED so the retry can claim it again.
      await transitionAction(actionId, "RUNNING", "APPROVED", {
        lastError: "Google was busy. Trying again.",
      });
      throw error;
    }
    console.error("gbp.apply: write failed", { error: errorLabel(error) });
    await failAction(
      actionId,
      "RUNNING",
      error instanceof GbpError && !isTransientGbpFailure(error)
        ? error.message.slice(0, 200)
        : "Google did not accept the change. Try again later."
    );
    return;
  }

  // Mark it SUBMITTED and queue its delayed verify job in ONE transaction. If the
  // process died between two separate writes, the action would sit at "Sent,
  // confirming" with nothing left to confirm it. The key includes the send count
  // so a send after a retry gets its own verify job instead of reusing a finished one.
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
      type: GBP_VERIFY_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_VERIFY_JOB}:${actionId}:${action.attempts}`,
      runAt: new Date(Date.now() + VERIFY_DELAY_MS),
      maxAttempts: VERIFY_MAX_ATTEMPTS,
    });
  });
  // Not RUNNING any more: another delivery of this job already finished the send.
  if (!queued) return;
  await wakeJob(queued);

  // Fast path: confirm with a fresh read right now. If Google already shows the
  // value the action is VERIFIED and the delayed job later finds nothing to do.
  await confirmOnGoogle(actionId, organizationId, ready, approved.data);
}

/**
 * Read the listing back and, only if it shows the approved value, mark the
 * action VERIFIED and close its recommendation. Returns whether it was
 * confirmed; a failed read counts as "not yet".
 */
async function confirmOnGoogle(
  actionId: string,
  organizationId: string,
  ready: GbpReady,
  approved: ApprovedPayload
): Promise<boolean> {
  if (approved.field === "attributes") {
    // Attributes are not in the contact read: read them back on their own and
    // compare only the ones we touched.
    const wanted = parseAttributeValue(approved.value);
    if (!wanted) return false;
    try {
      const now = await ready.provider.getAttributes({ organizationId }, ready.resourceName);
      if (!attributeChangeIsOnGoogle(wanted, now)) return false;
    } catch (error) {
      console.error("gbp.verify: read-back failed", { error: errorLabel(error) });
      return false;
    }
  } else {
    let remote;
    try {
      remote = await readRemoteContact(ready, organizationId);
    } catch (error) {
      console.error("gbp.verify: read-back failed", { error: errorLabel(error) });
      return false;
    }
    if (!remote || !remoteMatches(approved.field, approved.value, remote)) return false;
  }

  const verified = await transitionAction(actionId, "SUBMITTED", "VERIFIED", {
    verifiedAt: new Date(),
    lastError: null,
  });
  if (verified) {
    await prisma.recommendation.updateMany({
      where: {
        key: recommendationKey(approved.field),
        actions: { some: { id: actionId } },
        status: "OPEN",
      },
      data: { status: "RESOLVED" },
    });
  }
  return true;
}

/**
 * `gbp.verify`: re-read the listing for a SUBMITTED action. Keeps retrying on
 * a long delay and then gives up honestly: the action stays SUBMITTED ("sent,
 * confirming"), never VERIFIED, with a note that Google has not shown it.
 */
export async function handleGbpVerify(
  payload: unknown,
  context: JobContext
): Promise<void> {
  const { actionId } = parsePayload(actionPayload, payload);

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      status: true,
      businessId: true,
      externalRef: true,
      approvedPayload: true,
      business: { select: { organizationId: true } },
    },
  });
  if (!action || action.status !== "SUBMITTED") return;

  const approved = approvedPayloadSchema.safeParse(action.approvedPayload);
  if (!approved.success) return;

  const organizationId = action.business.organizationId;
  const ready = await resolveGbp(organizationId, action.externalRef);
  if ("unavailable" in ready) return;

  if (await confirmOnGoogle(actionId, organizationId, ready, approved.data)) {
    // The change is confirmed on Google: rescan now so the owner sees the score move today.
    await pruneFixChecksAfterScan(action.businessId, await runOptimizationScan(action.businessId));
    return;
  }

  if (context.attempt >= context.maxAttempts) {
    await prisma.action.updateMany({
      where: { id: actionId, status: "SUBMITTED" },
      data: { lastError: "Google has not shown this change yet." },
    });
    return;
  }
  throw new RetryJobError("Google has not shown the change yet", VERIFY_DELAY_MS);
}
