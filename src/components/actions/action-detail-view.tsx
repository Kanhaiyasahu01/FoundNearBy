import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ReplyTemplatePicker } from "@/components/actions/reply-template-picker";
import { ServicesChecklist } from "@/components/actions/services-checklist";
import { ActionStatusBadge, TestDataBadge } from "@/components/actions/status-badge";
import { VerifyListingBanner } from "@/components/business/verify-listing-banner";
import { WebsiteApprovalForm } from "@/components/website/website-approval-form";
import { primaryButtonClass, inputClass, Field } from "@/components/forms/field";
import { PostButtonFields } from "@/components/posts/post-button-fields";
import { PostImagePicker } from "@/components/posts/post-image-picker";
import { PostPhoto } from "@/components/posts/post-photo";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  acknowledgeActionAction,
  approveActionAction,
  deleteReviewReplyAction,
  dismissActionAction,
  editReviewReplyAction,
  retryActionAction,
} from "@/server/actions/actions";
import { loadGbpTarget, resolveGbp } from "@/server/actions/gbp-target";
import { displayFieldValue, GBP_FIELD_LABEL, parseServiceValue } from "@/server/actions/payload";
import { parseTickedParam } from "@/server/actions/service-suggest";
import { loadReadyList } from "@/server/ready/ready";
import { nextReadyId, parseSkipped } from "@/server/ready/ready-model";
import { getAction, type ActionView } from "@/server/actions/store";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { loadListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { guardrailPackFor, runReplyGuardrails } from "@/server/guardrails";
import { canUploadImages, listRecentPostImages } from "@/server/images/upload";
import { isLlmConfigured } from "@/server/llm/config";
import { listOwnGooglePhotos } from "@/server/media/own-photos";
import { POST_BUTTON_LABEL } from "@/server/posts/button";
import { guardSubjectFor } from "@/server/posts/topic";
import { buildReviewSpotlight } from "@/server/posts/review-spotlight";
import { draftPostFromReviewAction } from "@/server/posts/review-post-action";
import { REVIEW_REPLY_MAX } from "@/server/reputation/payload";
import { listReplyTemplates } from "@/server/reputation/templates";

type ActionDetailViewProps = {
  actionId: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const secondaryButtonClass =
  "inline-flex h-12 w-full items-center justify-center rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

const dangerButtonClass =
  "inline-flex h-12 w-full items-center justify-center rounded-full border border-red-200 dark:border-red-900/50 bg-card px-7 text-sm font-semibold text-red-700 dark:text-red-300 transition active:scale-[0.98] disabled:opacity-60";

/** What the owner should understand about where this change is. Never says "published" before a read-back. */
function progressNote(action: ActionView): string | null {
  if (action.kind === "website_generate") {
    switch (action.status) {
      case "APPROVED":
      case "RUNNING":
        return "Starting your website build…";
      case "SUBMITTED":
        return "The website builder accepted your request. We are checking that the site is live.";
      case "VERIFIED":
        return "Your website is live.";
      case "FAILED":
        return action.lastError ?? "Your website could not be built.";
      case "DISMISSED":
        return "You dismissed this. No website will be built.";
      default:
        return null;
    }
  }
  const place = action.isTestData ? "the test environment" : "Google";
  switch (action.status) {
    case "APPROVED":
    case "RUNNING":
      return `Sending your change to ${place}…`;
    case "SUBMITTED":
      return `${place} accepted the change. We are checking that it shows up.${
        action.lastError ? ` ${action.lastError}` : ""
      }`;
    case "VERIFIED":
      return action.isTestData
        ? "Confirmed in test mode. This is test data, not your real Google profile."
        : "Confirmed: your Google profile now shows this.";
    case "FAILED":
      return action.lastError ?? "This change could not be sent.";
    case "DISMISSED":
      return action.lastError?.startsWith("Replaced")
        ? `${action.lastError} It will not be sent.`
        : action.lastError?.startsWith("Owner deleted")
          ? "Reply removed from your Google profile."
          : "You dismissed this. It will not be sent.";
    default:
      return null;
  }
}

function ValueCard({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-xs font-semibold text-brand-muted">{label}</p>
      <p className="mt-1 text-sm break-words whitespace-pre-wrap text-ink">
        {value ?? "Empty"}
      </p>
    </div>
  );
}

/** True when this auto-send still counts toward the Agent activity badge. */
function isUnreviewedAgentActivity(action: ActionView): boolean {
  return (
    action.autoApproved &&
    !action.ownerAcknowledgedAt &&
    (action.status === "SUBMITTED" || action.status === "VERIFIED")
  );
}

/** A small count from our own redirect (`?drafted=3`); anything else reads as zero. */
function readCount(value: string | string[] | undefined): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : 0;
  return Number.isFinite(n) && n > 0 && n <= 99 ? n : 0;
}

/**
 * One action: what Google says now, what we will send, and the owner's
 * decision. Supports profile field updates and review replies (agent-drafted or
 * owner-edited). The id is only a lookup key inside the signed-in business.
 */
export async function ActionDetailView({ actionId, searchParams }: ActionDetailViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const [params, action, listingGate] = await Promise.all([
    searchParams,
    getAction(workspace.business.id, actionId),
    loadListingVerificationGate(workspace.business.id),
  ]);
  if (!action) notFound();

  const replyTemplates =
    action.kind === "review_reply" && action.status === "AWAITING_APPROVAL"
      ? await listReplyTemplates(workspace.business.id)
      : [];

  // A post waiting for approval can have its photo added or swapped: what the owner already uploaded
  // and the photos already on the listing (read live from Google).
  const postPhotoChoices =
    action.kind === "local_post" && action.status === "AWAITING_APPROVAL"
      ? await Promise.all([listRecentPostImages(workspace.business.id), listOwnGooglePhotos(workspace.business.id, workspace.organizationId)])
      : null;

  // The review queue ("Ready for your OK"): where this item sits, and what "skip for now" opens.
  const inQueue = params.queue === "1" && action.status === "AWAITING_APPROVAL";
  const skipped = inQueue ? parseSkipped(params.skip) : [];
  const queueRows = inQueue ? (await loadReadyList(workspace.business.id)).rows : [];
  const queuePosition = queueRows.findIndex((row) => row.id === action.id) + 1;
  const skipTarget = inQueue ? nextReadyId(queueRows, action.id, [...skipped, action.id]) : null;
  const queueFields = inQueue ? (
    <>
      <input type="hidden" name="queue" value="1" />
      <input type="hidden" name="skip" value={skipped.join(",")} />
    </>
  ) : null;

  const rawError = params.error;
  const error = (Array.isArray(rawError) ? rawError[0] : rawError)?.slice(0, 200);
  const isWebsite = action.kind === "website_generate";
  // The Google verification gate never applies to a website (ADR 0032): it is not a Google feature.
  const writesBlocked = listingGate.blocked && !isWebsite;
  const deleting = params.deleting === "1";
  // After "Draft descriptions with AI": how many were written and how many were not.
  const draftedCount = readCount(params.drafted);
  const draftFailedCount = readCount(params.failed);
  const note = progressNote(action);
  const busy =
    action.status === "APPROVED" ||
    action.status === "RUNNING" ||
    action.status === "SUBMITTED" ||
    deleting;
  const isReview = action.kind === "review_reply";
  const isPost = action.kind === "local_post";
  const isMedia = action.kind === "media_create";
  const isPlaceAction = action.kind === "place_action_link";
  const label = isReview
    ? "Reply"
    : isPost
      ? "Post"
      : isMedia
        ? "Photo URL"
        : isPlaceAction
          ? "Link"
          : action.field
          ? GBP_FIELD_LABEL[action.field]
          : "Value";
  const replyGuardPreview =
    (isReview || isPost) && action.status === "AWAITING_APPROVAL"
      ? runReplyGuardrails({
          text: action.value,
          pack: guardrailPackFor(workspace.business.category),
          subject: isPost ? guardSubjectFor(action.topic ?? "STANDARD") : "reply",
          reviewerName: action.reviewerDisplayName,
        })
      : null;

  const showAgentControls = isUnreviewedAgentActivity(action) || (
    isReview &&
    (action.status === "SUBMITTED" || action.status === "VERIFIED")
  );

  // Offer "share as a post" only where it can succeed (the action re-checks all of this).
  const canShareReview =
    isReview &&
    buildReviewSpotlight({
      starRating: action.starRating,
      comment: action.current,
      reviewerName: action.reviewerDisplayName,
    }).ok &&
    guardrailPackFor(workspace.business.category) === "general" &&
    getGbpProvider()?.capabilities().posts === "supported";

  let canDeleteReply = false;
  if (isReview && (action.status === "SUBMITTED" || action.status === "VERIFIED")) {
    const target = await loadGbpTarget(workspace.business.id);
    if (target) {
      const ready = await resolveGbp(target.organizationId, target.externalRef);
      if (!("unavailable" in ready)) {
        canDeleteReply =
          ready.provider.capabilities().reviewReplies === "supported";
      }
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <AutoRefresh active={busy} maxTicks={15} />
      <Link
        href={inQueue ? "/tools/ready" : "/actions"}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        {inQueue ? "Ready for your OK" : "Actions"}
      </Link>
      {inQueue && queuePosition > 0 ? (
        <div className="mt-1 flex items-center justify-between gap-3 rounded-2xl bg-lime/30 px-4 py-2.5 text-sm font-semibold text-ink">
          <span>
            {queuePosition} of {queueRows.length} waiting for your OK
          </span>
          {skipTarget ? (
            <Link
              href={`/actions/${skipTarget}?queue=1&skip=${[...skipped, action.id].join(",")}`}
              className="underline"
            >
              Skip for now
            </Link>
          ) : null}
        </div>
      ) : null}

      <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink md:text-3xl">
        {action.title}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <ActionStatusBadge status={action.status} />
        {action.isTestData ? <TestDataBadge /> : null}
        {action.autoApproved ? (
          <span className="rounded-full bg-lime/60 px-2.5 py-1 text-xs font-semibold text-accent-ink">
            Autopilot
          </span>
        ) : null}
        {(isReview || isPost) && action.proposedBy === "agent" ? (
          <span className="rounded-full bg-paper-deep px-2.5 py-1 text-xs font-semibold text-brand-muted">
            Agent draft
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-brand-muted">{action.detail}</p>
      {isReview && action.status === "AWAITING_APPROVAL" && action.heldNote ? (
        <p role="status" className="mt-3 rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          {action.heldNote}
        </p>
      ) : null}

      {writesBlocked ? (
        <div className="mt-5">
          <VerifyListingBanner gate={listingGate} />
        </div>
      ) : null}
      {error && !writesBlocked ? (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}
      {draftedCount > 0 || draftFailedCount > 0 ? (
        <p role="status" className="mt-5 rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          {draftedCount > 0
            ? `Drafted ${draftedCount} description${draftedCount === 1 ? "" : "s"}. Read and edit them, then approve. `
            : "Nothing could be drafted. "}
          {draftFailedCount > 0
            ? `${draftFailedCount} could not be drafted safely: write ${draftFailedCount === 1 ? "it" : "them"} yourself or leave ${draftFailedCount === 1 ? "it" : "them"} blank.`
            : ""}
        </p>
      ) : null}
      {replyGuardPreview && !replyGuardPreview.ok ? (
        <ul
          role="alert"
          className="mt-5 list-disc rounded-xl bg-amber-50 px-4 py-3 pl-8 text-sm font-medium text-amber-950"
        >
          {replyGuardPreview.violations.map((v) => (
            <li key={v.ruleId}>{v.message}</li>
          ))}
          <li className="mt-1 list-none font-normal text-amber-900/80">
            Edit the draft below, then approve.
          </li>
        </ul>
      ) : null}
      {deleting ? (
        <p
          role="status"
          className="mt-5 rounded-xl bg-paper-deep px-4 py-3 text-sm font-medium text-ink"
        >
          Removing the reply from your Google profile…
        </p>
      ) : null}
      {note ? (
        <p
          role="status"
          className={`mt-5 rounded-xl px-4 py-3 text-sm font-medium ${
            action.status === "FAILED" ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" : "bg-paper-deep text-ink"
          }`}
        >
          {note}
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-3">
        {isPost && action.imageUrl && !postPhotoChoices ? (
          <PostPhoto url={action.imageUrl} variant="card" />
        ) : null}
        {isPost && action.button && action.status !== "AWAITING_APPROVAL" ? (
          <p className="mt-3 text-sm text-brand-muted">
            Button: <span className="font-semibold text-ink">{POST_BUTTON_LABEL[action.button.type]}</span>
            {action.button.url ? ` (${action.button.url})` : ""}
          </p>
        ) : null}
        {isPost && action.postFacts.length > 0 ? (
          <dl className="rounded-2xl border border-line bg-card px-4 py-3 text-sm">
            {action.postFacts.map((fact) => (
              <div key={fact.label} className="py-1.5">
                <dt className="text-xs font-semibold text-brand-muted">
                  {fact.label}
                </dt>
                <dd className="mt-0.5 break-words text-ink">{fact.value}</dd>
              </div>
            ))}
            <p className="border-t border-line pt-2 text-xs text-brand-muted">
              These are the details you typed. They are sent exactly as shown.
            </p>
          </dl>
        ) : null}
        {isWebsite ? null : (
        <ValueCard
          label={
            isReview
              ? action.starRating
                ? `Customer review (${action.starRating}★)`
                : "Customer review"
              : isPost && action.current
                ? "Schedule"
                : isMedia
                  ? "Photo details"
                  : isPlaceAction
                    ? "Kind of link"
                    : action.isTestData
                    ? "On the test profile now"
                    : "On Google now"
          }
          value={
            isReview
              ? [
                  action.reviewerDisplayName
                    ? `${action.reviewerDisplayName}:`
                    : null,
                  action.current,
                ]
                  .filter(Boolean)
                  .join(" ") || null
              : action.field && action.current
                ? displayFieldValue(action.field, action.current)
                : action.current
          }
        />
        )}
        {/* For an owner who does not read the customer's language: what was said, and what goes back. */}
        {isReview && (action.reviewEnglish || action.replyEnglish) ? (
          <dl className="rounded-2xl border border-line bg-paper-deep px-4 py-3 text-sm">
            <p className="text-xs font-semibold text-brand-muted">
              In English{action.language ? ` · the customer wrote in ${action.language}` : ""}
            </p>
            {action.reviewEnglish ? (
              <div className="mt-2">
                <dt className="text-xs text-brand-muted">Review</dt>
                <dd className="mt-0.5 break-words text-ink">{action.reviewEnglish}</dd>
              </div>
            ) : null}
            {action.replyEnglish ? (
              <div className="mt-2">
                <dt className="text-xs text-brand-muted">AI draft reply</dt>
                <dd className="mt-0.5 break-words text-ink">{action.replyEnglish}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {isWebsite ? (
          action.status === "AWAITING_APPROVAL" ? (
            <WebsiteApprovalForm actionId={action.id} note={action.value} queueFields={queueFields} />
          ) : action.value ? (
            <ValueCard label="Your note for the builder" value={action.value} />
          ) : null
        ) : action.status === "AWAITING_APPROVAL" ? (
          writesBlocked ? (
            <ValueCard
              label={`${label} ready after verification`}
              value={
                action.field
                  ? displayFieldValue(action.field, action.value)
                  : action.value
              }
            />
          ) : (
            <form action={approveActionAction} className="flex flex-col gap-3">
              <input type="hidden" name="actionId" value={action.id} />
              {queueFields}
              {isPlaceAction ? (
                <>
                  <ValueCard label="Link we will add" value={action.value} />
                  <p className="text-xs text-brand-muted">
                    Google shows this as a button on your Google profile. Nothing goes live until we read it back.
                  </p>
                </>
              ) : action.field === "services" ? (
                <ServicesChecklist
                  value={action.value}
                  canDraft={isLlmConfigured()}
                  ticked={parseTickedParam(params.ticked, parseServiceValue(action.value)?.add.length ?? 0)}
                />
              ) : action.field === "hours" ||
                action.field === "categories" ||
                action.field === "attributes" ? (
                <>
                  <input type="hidden" name="value" value={action.value} />
                  <ValueCard
                    label={`${label} we will send`}
                    value={displayFieldValue(action.field, action.value)}
                  />
                  <p className="text-xs text-brand-muted">
                    {action.field === "hours"
                      ? "These are the opening hours to send. Approve to put them on your Google profile; nothing else on it changes."
                      : action.field === "attributes"
                        ? "Only the attributes listed here change; everything else on your Google profile stays as it is. If one of them changed on Google since you asked, we stop and tell you instead of overwriting it."
                        : "Your main category stays the same. If your categories changed on Google since you asked, we stop and tell you instead of overwriting them."}
                  </p>
                </>
              ) : (
                <>
                {isPost && postPhotoChoices ? (
                  <div className="flex flex-col gap-2">
                    {action.needsPhoto ? (
                      <p role="status" className="rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
                        This post needs a photo{action.photoHint ? ` (${action.photoHint})` : ""}. Add one below, or approve without it.
                      </p>
                    ) : null}
                    <PostImagePicker
                      canUpload={canUploadImages()}
                      recent={postPhotoChoices[0]}
                      googlePhotos={postPhotoChoices[1].map((p) => ({ ...p, mediaName: p.id }))}
                      initialUrl={action.imageUrl}
                      initialMediaName={action.photoMediaName}
                      wantedTag={action.photoHint ? action.photoHint.split(" ")[0].toLowerCase() : null}
                    />
                  </div>
                ) : null}
                {isPost && postPhotoChoices && action.topic !== "OFFER" ? (
                  <PostButtonFields
                    defaultType={action.button?.type ?? null}
                    defaultUrl={action.button?.url ?? null}
                    hasPhone={Boolean(workspace.business.location?.phone)}
                  />
                ) : null}
                <Field
                  label={`${label} we will send`}
                  htmlFor="value"
                  hint={
                    isReview
                      ? "Edit the agent draft or write your own reply, then approve."
                      : isPost
                        ? "Edit the post text, then approve. Nothing goes live until we read it back."
                        : isMedia
                          ? "Confirm the https image URL, then approve."
                          : "You can edit this before approving."
                  }
                >
                  {isReview || isPost || action.field === "description" ? (
                    <>
                      {isReview && replyTemplates.length > 0 ? (
                        <div className="mb-2">
                          <ReplyTemplatePicker
                            templates={replyTemplates}
                            textareaId="value"
                          />
                        </div>
                      ) : null}
                      <textarea
                        id="value"
                        name="value"
                        defaultValue={action.value}
                        rows={isReview || isPost ? 5 : 6}
                        maxLength={isReview ? REVIEW_REPLY_MAX : isPost ? 1500 : 750}
                        className={`${inputClass} h-auto py-3`}
                      />
                    </>
                  ) : (
                    <input
                      id="value"
                      name="value"
                      defaultValue={action.value}
                      inputMode={action.field === "phone" ? "tel" : "url"}
                      autoComplete="off"
                      className={inputClass}
                    />
                  )}
                </Field>
                </>
              )}
              <SubmitButton pendingLabel="Approving…" className={primaryButtonClass}>
                Approve and send
              </SubmitButton>
            </form>
          )
        ) : showAgentControls && isReview && !writesBlocked ? (
          <form action={editReviewReplyAction} className="flex flex-col gap-3">
            <input type="hidden" name="actionId" value={action.id} />
            <Field
              label="Reply on your Google profile"
              htmlFor="value"
              hint="Edit and send an update. We confirm it shows up before calling it done."
            >
              <textarea
                id="value"
                name="value"
                defaultValue={action.value}
                rows={5}
                maxLength={REVIEW_REPLY_MAX}
                className={`${inputClass} h-auto py-3`}
              />
            </Field>
            <SubmitButton pendingLabel="Updating…" className={primaryButtonClass}>
              Update reply
            </SubmitButton>
          </form>
        ) : (
          <ValueCard
            label={`${label} we send`}
            value={
              action.field
                ? displayFieldValue(action.field, action.value)
                : action.value
            }
          />
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3">
        {isUnreviewedAgentActivity(action) ? (
          <form action={acknowledgeActionAction}>
            <input type="hidden" name="actionId" value={action.id} />
            <SubmitButton pendingLabel="Saving…" className={secondaryButtonClass}>
              Acknowledge — looks good
            </SubmitButton>
          </form>
        ) : null}

        {canShareReview ? (
          <form action={draftPostFromReviewAction} className="flex flex-col gap-1.5">
            <input type="hidden" name="actionId" value={action.id} />
            <SubmitButton pendingLabel="Drafting…" className={secondaryButtonClass}>
              Share as a Google post
            </SubmitButton>
            <p className="text-xs text-brand-muted">
              Makes a draft quoting this review word for word. You approve it
              before anything is posted.
            </p>
          </form>
        ) : null}

        {isReview &&
        (action.status === "SUBMITTED" || action.status === "VERIFIED") &&
        !writesBlocked ? (
          canDeleteReply ? (
            <form action={deleteReviewReplyAction}>
              <input type="hidden" name="actionId" value={action.id} />
              <SubmitButton
                pendingLabel="Deleting…"
                className={dangerButtonClass}
              >
                Delete reply from your Google profile
              </SubmitButton>
            </form>
          ) : (
            <p className="text-xs text-brand-muted">
              This connection cannot delete review replies. You can still edit
              the reply or acknowledge it.
            </p>
          )
        ) : null}

        {action.status === "FAILED" && !writesBlocked ? (
          <form action={retryActionAction}>
            <input type="hidden" name="actionId" value={action.id} />
            <SubmitButton pendingLabel="Retrying…" className={primaryButtonClass}>
              Try again
            </SubmitButton>
          </form>
        ) : null}
        {action.status === "AWAITING_APPROVAL" ||
        action.status === "FAILED" ||
        action.status === "APPROVED" ? (
          <form action={dismissActionAction}>
            <input type="hidden" name="actionId" value={action.id} />
            {queueFields}
            <SubmitButton pendingLabel="Dismissing…" className={secondaryButtonClass}>
              Not now, dismiss
            </SubmitButton>
          </form>
        ) : null}
      </div>
    </div>
  );
}
