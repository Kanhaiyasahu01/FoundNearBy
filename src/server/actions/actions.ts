"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { GBP_APPLY_JOB } from "@/server/actions/gbp-jobs";
import {
  chooseServices,
  gbpActionPayloadSchema,
  parseFieldValue,
  type ServicePick,
} from "@/server/actions/payload";
import { safeNextPath } from "@/server/actions/safe-next";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { loadGbpTarget, resolveGbp } from "@/server/actions/gbp-target";
import { transitionAction } from "@/server/actions/store";
import { approvalsLeft } from "@/server/billing/entitlement";
import { loadNextReadyId } from "@/server/ready/ready";
import { parseSkipped } from "@/server/ready/ready-model";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { saveServiceDescriptions } from "@/server/business/service-descriptions";
import { kickJobs } from "@/server/jobs/kick";
import { enqueueJobIn, wakeJob } from "@/server/jobs/store";
import {
  GBP_REVIEW_APPLY_JOB,
  GBP_REVIEW_DELETE_JOB,
} from "@/server/reputation/jobs";
import {
  formatReplyGuardrailError,
  guardrailPackFor,
  runReplyGuardrails,
} from "@/server/guardrails";
import { freezeMediaCreate } from "@/server/media/freeze";
import { GBP_MEDIA_APPLY_JOB } from "@/server/media/jobs";
import { releaseImage } from "@/server/images/release";
import { GBP_POST_APPLY_JOB } from "@/server/posts/jobs";
import { findWaitingSeriesPosts } from "@/server/posts/series-store";
import { GBP_PLACE_ACTION_APPLY_JOB } from "@/server/placeactions/jobs";
import { placeActionPayloadSchema } from "@/server/placeactions/payload";
import { approveWebsiteBuild } from "@/server/website/approve";
import { parseButtonForm, type PostButton } from "@/server/posts/button";
import { freezeLocalPost } from "@/server/posts/freeze";
import {
  approvedReviewReplySchema,
  parseReplyValue,
  reviewReplyPayloadSchema,
} from "@/server/reputation/payload";
import { queueReviewsSync } from "@/server/reputation/schedule";
import {
  LISTING_UNVERIFIED_OWNER_MESSAGE,
  loadListingVerificationGate,
} from "@/server/channels/gbp/listing-verification";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

const actionIdSchema = z.string().trim().min(1).max(64);

/**
 * Who is asking and for which business. Both come from the server session,
 * never from the form: the form only carries an action id, which is then looked
 * up *inside* this business, so another tenant's id simply is not found.
 */
async function requireBusinessContext() {
  const user = await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");
  return {
    userId: user.id,
    businessId: business.id,
    // Category rules (healthcare, legal) come from the same cached workspace read.
    pack: guardrailPackFor(business.category),
    // The Call button dials the listing's number, so it needs one.
    hasPhone: Boolean(business.location?.phone),
  };
}

/**
 * The ticked rows of the services approval screen. Rows are identified by
 * position (`service` = "0", "1", ...) and each has its own `description_<i>`
 * box; service names are never read from the form.
 */
function readServicePicks(formData: FormData): ServicePick[] {
  return formData
    .getAll("service")
    .flatMap((raw): ServicePick[] => {
      const index = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
      if (!Number.isInteger(index)) return [];
      const typed = formData.get(`description_${index}`);
      return [{ index, description: typeof typed === "string" ? typed : undefined }];
    });
}

/** Where to go after a one-tap action: the form's `next` if it is a safe in-app path, else `fallback`. */
function safeNext(formData: FormData, fallback: string): string {
  return safeNextPath(formData.get("next"), fallback);
}

/** Whether this form came from the review queue, and which items the owner skipped for now. */
function readQueue(formData: FormData): { queue: boolean; skipped: string[] } {
  if (formData.get("queue") !== "1") return { queue: false, skipped: [] };
  return { queue: true, skipped: parseSkipped(formData.get("skip")) };
}

/** `?queue=1&skip=a,b` for a link or redirect that stays inside the review queue. */
function queueSuffix(skipped: readonly string[]): string {
  return `queue=1${skipped.length > 0 ? `&skip=${skipped.join(",")}` : ""}`;
}

/**
 * The action page for `actionId`, keeping the owner in the review queue when they came from it,
 * with an error message when there is one (so a guardrail refusal does not drop them out).
 */
function detailHref(formData: FormData, actionId: string, error?: string): string {
  const parts: string[] = [];
  if (error) parts.push(`error=${encodeURIComponent(error)}`);
  const queue = readQueue(formData);
  if (queue.queue) parts.push(queueSuffix(queue.skipped));
  return `/actions/${actionId}${parts.length > 0 ? `?${parts.join("&")}` : ""}`;
}

/**
 * Where to go after the owner decides on an action. From the review queue: the NEXT waiting item,
 * read fresh now (autopilot may have changed what waits since the page was drawn), or the
 * "All caught up" page when nothing else waits. Otherwise the form's safe `next`, else `fallback`.
 */
async function afterDecision(
  formData: FormData,
  businessId: string,
  actionId: string,
  fallback: string
): Promise<never> {
  const queue = readQueue(formData);
  if (!queue.queue) redirect(safeNext(formData, fallback));
  const next = await loadNextReadyId(businessId, actionId, queue.skipped);
  redirect(next ? `/actions/${next}?${queueSuffix(queue.skipped)}` : "/tools/ready");
}

/**
 * After the owner dismisses a photo or a post, remove its photo from the image host. Reads the
 * action's own payload (tenant-scoped); a link that is not one of our uploads is ignored.
 */
async function releaseDismissedPhoto(businessId: string, actionId: string): Promise<void> {
  const row = await prisma.action.findFirst({ where: { id: actionId, businessId }, select: { payload: true } });
  const payload = row?.payload as { sourceUrl?: unknown; imageUrl?: unknown } | null;
  const url = typeof payload?.sourceUrl === "string" ? payload.sourceUrl : typeof payload?.imageUrl === "string" ? payload.imageUrl : null;
  await releaseImage(businessId, url);
}

/** Read the action id field, or bounce to the centre if it is missing/oversized. */
function readActionId(formData: FormData): string {
  const parsed = actionIdSchema.safeParse(formData.get("actionId"));
  if (!parsed.success) redirect("/actions");
  return parsed.data;
}

/** This business's action, or back to the centre (unknown id and foreign id look the same). */
async function loadOwnAction(businessId: string, actionId: string) {
  const action = await prisma.action.findFirst({
    where: { id: actionId, businessId },
    select: {
      id: true,
      type: true,
      status: true,
      payload: true,
      approvedPayload: true,
      autoApproved: true,
      ownerAcknowledgedAt: true,
      attempts: true,
    },
  });
  if (!action) redirect("/actions");
  return action;
}

/**
 * Move an action to APPROVED and queue its send in ONE transaction, so there is
 * never an approved action without a job (a crash between the two would leave
 * it "waiting to run" forever). The job key includes the attempt count so a
 * retry is a new job and a double click is not. Workers are woken only after
 * the commit. Returns whether this call made the move.
 */
async function approveAndQueue(
  actionId: string,
  from: "AWAITING_APPROVAL" | "FAILED" | "SUBMITTED" | "VERIFIED",
  attempts: number,
  jobType: string,
  data: Parameters<typeof transitionAction>[3],
  options?: { runAt?: Date }
): Promise<boolean> {
  const queued = await prisma.$transaction(async (tx) => {
    const moved = await transitionAction(actionId, from, "APPROVED", data, tx);
    if (!moved) return null;
    return enqueueJobIn(tx, {
      type: jobType,
      payload: { actionId },
      idempotencyKey: `${jobType}:${actionId}:${attempts}`,
      maxAttempts: 4,
      runAt: options?.runAt,
    });
  });
  if (!queued) return false;

  await wakeJob(queued);
  kickJobs();
  return true;
}

/**
 * Owner approves every waiting post in one series (content calendar). Each post
 * is still frozen and checked individually; only the click is shared. Scoped to
 * this business and to AWAITING_APPROVAL, so it cannot touch other tenants or
 * already-sent posts. Bounded to the series cap.
 */
export async function approvePostSeriesAction(formData: FormData): Promise<void> {
  const { userId, businessId, pack } = await requireBusinessContext();
  const seriesId = z
    .string()
    .trim()
    .min(1)
    .max(64)
    .safeParse(formData.get("seriesId"));
  if (!seriesId.success) redirect("/tools/calendar");

  const listingGate = await loadListingVerificationGate(businessId);
  if (listingGate.blocked) {
    redirect(
      `/tools/calendar?error=${encodeURIComponent(LISTING_UNVERIFIED_OWNER_MESSAGE)}`
    );
  }

  const allowed = await approvalsLeft(businessId);
  if (allowed === 0) redirect("/upgrade");

  const waiting = await findWaitingSeriesPosts(businessId, seriesId.data);

  let approved = 0;
  for (const action of waiting) {
    if (approved >= allowed) break;
    const frozen = freezeLocalPost(action.payload, null, pack);
    if (!frozen.ok) continue;
    const moved = await approveAndQueue(
      action.id,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_POST_APPLY_JOB,
      {
        approvedPayload: frozen.approved,
        approvedById: userId,
        approvedAt: new Date(),
      },
      { runAt: frozen.runAt }
    );
    if (moved) approved += 1;
  }
  redirect(`/tools/calendar?approved=${approved}`);
}

/**
 * Owner approves every waiting photo of one drip with one tap. Each photo is frozen on its own (its
 * category and time kept), checked against the listing gate first, and sent at its own time. Scoped
 * to this business, this batch and AWAITING_APPROVAL, so it cannot touch another tenant, a photo
 * added on its own, or one already sent.
 */
export async function approvePhotoBatchAction(formData: FormData): Promise<void> {
  const { userId, businessId } = await requireBusinessContext();
  const batchId = z.string().trim().min(1).max(64).safeParse(formData.get("batchId"));
  if (!batchId.success) redirect("/tools/photos");

  const listingGate = await loadListingVerificationGate(businessId);
  if (listingGate.blocked) {
    redirect(`/tools/photos?error=${encodeURIComponent(LISTING_UNVERIFIED_OWNER_MESSAGE)}`);
  }

  const allowed = await approvalsLeft(businessId);
  if (allowed === 0) redirect("/upgrade");

  const waiting = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_MEDIA_CREATE",
      status: "AWAITING_APPROVAL",
      payload: { path: ["batchId"], equals: batchId.data },
    },
    orderBy: { createdAt: "asc" },
    take: 40,
    select: { id: true, payload: true, attempts: true },
  });

  let approved = 0;
  for (const action of waiting) {
    if (approved >= allowed) break;
    const frozen = freezeMediaCreate(action.payload, null);
    if (!frozen.ok) continue;
    const moved = await approveAndQueue(
      action.id,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_MEDIA_APPLY_JOB,
      { approvedPayload: frozen.approved, approvedById: userId, approvedAt: new Date() },
      { runAt: frozen.runAt ?? undefined }
    );
    if (moved) approved += 1;
  }
  redirect(`/tools/photos?approved=${approved}`);
}

/**
 * Owner approves a suggested change, optionally after editing the value. The
 * approved value is validated and frozen on the action; only that snapshot is
 * ever sent. Works for profile field updates and review replies (agent-drafted
 * or owner-written). Nothing reaches Google here: the send is a background job.
 */
export async function approveActionAction(formData: FormData): Promise<void> {
  const { userId, businessId, pack, hasPhone } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);
  // Already decided (for example a double tap): in the queue, move on to the next one.
  if (action.status !== "AWAITING_APPROVAL") {
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  // A website is not a Google feature (ADR 0032): it is approved BEFORE the Google verification gate below, so a
  // business whose listing is unverified, or not connected at all, can still build its website.
  if (action.type === "WEBSITE_GENERATE") {
    const result = await approveWebsiteBuild({
      actionId,
      businessId,
      userId,
      instructions: formData.get("instructions"),
    });
    if (!result.ok) redirect(detailHref(formData, actionId, result.error));
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  // The paywall: after the free changes, sending more to Google needs a plan.
  if ((await approvalsLeft(businessId)) === 0) redirect("/upgrade");

  // Real Google refuses public writes until the listing is verified.
  const listingGate = await loadListingVerificationGate(businessId);
  if (listingGate.blocked) {
    redirect(detailHref(formData, actionId, LISTING_UNVERIFIED_OWNER_MESSAGE));
  }

  const edited = formData.get("value");

  if (action.type === "GBP_REVIEW_REPLY") {
    const proposal = reviewReplyPayloadSchema.safeParse(action.payload);
    if (!proposal.success) redirect("/actions");
    const value = parseReplyValue(
      typeof edited === "string" && edited.trim() ? edited : proposal.data.reply
    );
    if (!value.ok) {
      redirect(detailHref(formData, actionId, value.error));
    }
    const guard = runReplyGuardrails({
      text: value.value,
      pack,
      reviewerName: proposal.data.reviewerDisplayName,
    });
    if (!guard.ok) {
      redirect(detailHref(formData, actionId, formatReplyGuardrailError(guard)));
    }
    await approveAndQueue(
      actionId,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_REVIEW_APPLY_JOB,
      {
        approvedPayload: {
          reviewName: proposal.data.reviewName,
          reply: value.value,
        },
        approvedById: userId,
        approvedAt: new Date(),
      }
    );
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  if (action.type === "GBP_LOCAL_POST") {
    // The approval screen has a photo field: what it holds replaces the drafted photo (empty removes it).
    const photoField = formData.get("imageUrl");
    const nameField = formData.get("photoMediaName");
    const photo =
      typeof photoField === "string"
        ? {
            imageUrl: photoField.trim() || null,
            photoMediaName: typeof nameField === "string" && nameField.trim() ? nameField.trim() : null,
          }
        : undefined;
    // The approval screen also has a button choice: what it holds replaces the drafted button.
    let button: { type: PostButton | null; url: string | null } | undefined;
    const buttonField = formData.get("callToActionType");
    if (typeof buttonField === "string") {
      const parsed = parseButtonForm({
        rawType: buttonField,
        rawUrl: formData.get("callToActionUrl"),
        // An offer post drops the button when it is frozen, so it is read as an update here.
        topicType: "STANDARD",
        hasPhone,
      });
      if (!parsed.ok) redirect(detailHref(formData, actionId, parsed.error));
      button = { type: parsed.type, url: parsed.url };
    }
    const frozen = freezeLocalPost(
      action.payload,
      typeof edited === "string" ? edited : null,
      pack,
      photo,
      button
    );
    if (!frozen.ok) {
      redirect(detailHref(formData, actionId, frozen.error));
    }
    await approveAndQueue(
      actionId,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_POST_APPLY_JOB,
      {
        approvedPayload: frozen.approved,
        approvedById: userId,
        approvedAt: new Date(),
      },
      { runAt: frozen.runAt }
    );
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  if (action.type === "GBP_PLACE_ACTION_LINK") {
    // The link is exactly what the owner asked for on the card; there is nothing to edit here. It is
    // checked again against its schema, then frozen as the only thing the worker may send.
    const proposal = placeActionPayloadSchema.safeParse(action.payload);
    if (!proposal.success) redirect(detailHref(formData, actionId, "Check the link and try again"));
    await approveAndQueue(
      actionId,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_PLACE_ACTION_APPLY_JOB,
      {
        approvedPayload: proposal.data,
        approvedById: userId,
        approvedAt: new Date(),
      }
    );
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  if (action.type === "GBP_MEDIA_CREATE") {
    // The same freeze for every way of approving a photo, so the category and the schedule the
    // owner chose can never be dropped on the way to Google.
    const frozen = freezeMediaCreate(action.payload, typeof edited === "string" ? edited : null);
    if (!frozen.ok) {
      redirect(detailHref(formData, actionId, frozen.error));
    }
    await approveAndQueue(
      actionId,
      "AWAITING_APPROVAL",
      action.attempts,
      GBP_MEDIA_APPLY_JOB,
      {
        approvedPayload: frozen.approved,
        approvedById: userId,
        approvedAt: new Date(),
      },
      { runAt: frozen.runAt ?? undefined }
    );
    return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
  }

  const proposal = gbpActionPayloadSchema.safeParse(action.payload);
  if (!proposal.success) redirect("/actions");

  // Services: the owner ticks which proposed services to add and may edit each
  // description. Rows are matched by position in the proposal, so a forged form
  // can add no service the proposal did not contain, and every description passes
  // the category guardrails (ADR 0026).
  let serviceDescriptions: { name: string; description: string | null }[] = [];
  let value: { ok: true; value: string } | { ok: false; error: string };
  if (proposal.data.field === "services") {
    const chosen = chooseServices(proposal.data.value, readServicePicks(formData), pack);
    if (chosen.ok) serviceDescriptions = chosen.descriptions;
    value = chosen.ok ? { ok: true, value: chosen.value } : chosen;
  } else {
    // Attributes were chosen on the owner's own card, so the approval is a plain
    // confirm of exactly what was saved: a posted value is never used (ADR 0030).
    value = parseFieldValue(
      proposal.data.field,
      proposal.data.field !== "attributes" && typeof edited === "string" && edited.trim()
        ? edited
        : proposal.data.value
    );
  }
  if (!value.ok) {
    redirect(detailHref(formData, actionId, value.error));
  }
  // The approved text becomes the profile's own description, so the next
  // detection run sees the same value and does not propose a different one.
  if (serviceDescriptions.length > 0) {
    await saveServiceDescriptions(businessId, serviceDescriptions);
  }

  await approveAndQueue(
    actionId,
    "AWAITING_APPROVAL",
    action.attempts,
    GBP_APPLY_JOB,
    {
      approvedPayload: { field: proposal.data.field, value: value.value },
      approvedById: userId,
      approvedAt: new Date(),
    }
  );
  // From the review queue this moves on to the next waiting item; otherwise the form's `next`.
  return afterDecision(formData, businessId, actionId, `/actions/${actionId}`);
}

/** Owner declines a suggestion (or gives up on a failed one). It is kept as history and never re-proposed. */
export async function dismissActionAction(formData: FormData): Promise<void> {
  const { businessId } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);

  if (
    action.status === "AWAITING_APPROVAL" ||
    action.status === "APPROVED" ||
    action.status === "FAILED"
  ) {
    const dismissed = await transitionAction(actionId, action.status, "DISMISSED");
    // A photo (or a post's photo) that will never be sent must not stay on the image host.
    if (dismissed && (action.type === "GBP_MEDIA_CREATE" || action.type === "GBP_LOCAL_POST")) {
      await releaseDismissedPhoto(businessId, actionId);
    }
  }
  return afterDecision(formData, businessId, actionId, "/actions");
}

/** Owner retries a failed action with the value they already approved (for example after reconnecting Google). */
export async function retryActionAction(formData: FormData): Promise<void> {
  const { userId, businessId } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);

  // A website retry runs the website job and never reads the Google verification gate: it is not a Google write.
  // Handled first, so it can never fall through to the profile apply job below.
  if (action.status === "FAILED" && action.type === "WEBSITE_GENERATE") {
    await approveWebsiteBuild({ actionId, businessId, userId, from: "FAILED" });
    redirect(`/actions/${actionId}`);
  }

  if (action.status === "FAILED") {
    const listingGate = await loadListingVerificationGate(businessId);
    if (listingGate.blocked) {
      redirect(
        `/actions/${actionId}?error=${encodeURIComponent(LISTING_UNVERIFIED_OWNER_MESSAGE)}`
      );
    }
    const jobType =
      action.type === "GBP_REVIEW_REPLY"
        ? GBP_REVIEW_APPLY_JOB
        : action.type === "GBP_LOCAL_POST"
          ? GBP_POST_APPLY_JOB
          : action.type === "GBP_MEDIA_CREATE"
            ? GBP_MEDIA_APPLY_JOB
            : action.type === "GBP_PLACE_ACTION_LINK"
              ? GBP_PLACE_ACTION_APPLY_JOB
              : GBP_APPLY_JOB;
    await approveAndQueue(actionId, "FAILED", action.attempts, jobType, {
      lastError: null,
    });
  }
  redirect(`/actions/${actionId}`);
}

/** Owner asks to compare the profile with Google now. Queues a read-only check. */
export async function checkGoogleAction(): Promise<void> {
  const { businessId } = await requireBusinessContext();
  await queueGbpCheck(businessId);
  redirect("/actions?checked=1");
}

/**
 * Owner asks to sync reviews. Queues a read + agent draft job; replies still
 * need approval before anything is written to Google.
 */
export async function checkReviewsAction(): Promise<void> {
  const { businessId } = await requireBusinessContext();
  await queueReviewsSync(businessId);
  redirect("/actions?reviews=1");
}

/**
 * Owner clears one auto-sent item from the Agent activity badge. Does not
 * change Google state — acknowledge ≠ delete.
 */
export async function acknowledgeActionAction(formData: FormData): Promise<void> {
  const { businessId } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);

  if (
    action.autoApproved &&
    !action.ownerAcknowledgedAt &&
    (action.status === "SUBMITTED" || action.status === "VERIFIED")
  ) {
    await prisma.action.updateMany({
      where: {
        id: actionId,
        businessId,
        autoApproved: true,
        ownerAcknowledgedAt: null,
        status: { in: ["SUBMITTED", "VERIFIED"] },
      },
      data: { ownerAcknowledgedAt: new Date() },
    });
  }
  redirect(`/actions/${actionId}`);
}

/**
 * Owner edits a sent review reply and re-queues apply+verify. Uses revise
 * transitions SUBMITTED|VERIFIED → APPROVED (status machine only; workers
 * never invent this path).
 */
export async function editReviewReplyAction(formData: FormData): Promise<void> {
  const { userId, businessId } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);

  if (action.type !== "GBP_REVIEW_REPLY") redirect(`/actions/${actionId}`);
  if (action.status !== "SUBMITTED" && action.status !== "VERIFIED") {
    redirect(`/actions/${actionId}`);
  }

  const listingGate = await loadListingVerificationGate(businessId);
  if (listingGate.blocked) {
    redirect(
      `/actions/${actionId}?error=${encodeURIComponent(LISTING_UNVERIFIED_OWNER_MESSAGE)}`
    );
  }

  const proposal = reviewReplyPayloadSchema.safeParse(action.payload);
  const previous = approvedReviewReplySchema.safeParse(action.approvedPayload);
  const reviewName = previous.success
    ? previous.data.reviewName
    : proposal.success
      ? proposal.data.reviewName
      : null;
  if (!reviewName) redirect("/actions");

  const edited = formData.get("value");
  const fallbackReply = previous.success
    ? previous.data.reply
    : proposal.success
      ? proposal.data.reply
      : "";
  const value = parseReplyValue(
    typeof edited === "string" ? edited : fallbackReply
  );
  if (!value.ok) {
    redirect(`/actions/${actionId}?error=${encodeURIComponent(value.error)}`);
  }

  await approveAndQueue(
    actionId,
    action.status,
    action.attempts,
    GBP_REVIEW_APPLY_JOB,
    {
      approvedPayload: { reviewName, reply: value.value },
      approvedById: userId,
      approvedAt: new Date(),
      // Re-open in Agent activity until the owner acknowledges the new send.
      ownerAcknowledgedAt: null,
      submittedAt: null,
      verifiedAt: null,
      lastError: null,
    }
  );
  redirect(`/actions/${actionId}`);
}

/**
 * Owner asks to delete a sent review reply on the listing. Queues
 * `gbp.review.delete`; success settles DISMISSED + acknowledged after verify.
 */
export async function deleteReviewReplyAction(formData: FormData): Promise<void> {
  const { businessId } = await requireBusinessContext();
  const actionId = readActionId(formData);
  const action = await loadOwnAction(businessId, actionId);

  if (action.type !== "GBP_REVIEW_REPLY") redirect(`/actions/${actionId}`);
  if (action.status !== "SUBMITTED" && action.status !== "VERIFIED") {
    redirect(`/actions/${actionId}`);
  }

  const listingGate = await loadListingVerificationGate(businessId);
  if (listingGate.blocked) {
    redirect(
      `/actions/${actionId}?error=${encodeURIComponent(LISTING_UNVERIFIED_OWNER_MESSAGE)}`
    );
  }

  const target = await loadGbpTarget(businessId);
  if (!target) {
    redirect(
      `/actions/${actionId}?error=${encodeURIComponent("Google is not connected.")}`
    );
  }
  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    redirect(
      `/actions/${actionId}?error=${encodeURIComponent("Google is not available right now.")}`
    );
  }
  if (ready.provider.capabilities().reviewReplies !== "supported") {
    redirect(
      `/actions/${actionId}?error=${encodeURIComponent(
        "This connection cannot delete review replies."
      )}`
    );
  }

  const queued = await prisma.$transaction(async (tx) => {
    return enqueueJobIn(tx, {
      type: GBP_REVIEW_DELETE_JOB,
      payload: { actionId },
      idempotencyKey: `${GBP_REVIEW_DELETE_JOB}:${actionId}:${action.attempts}`,
      maxAttempts: 4,
    });
  });
  await wakeJob(queued);
  kickJobs();
  redirect(`/actions/${actionId}?deleting=1`);
}
