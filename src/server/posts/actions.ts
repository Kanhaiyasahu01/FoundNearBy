"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import {
  formatReplyGuardrailError,
  guardrailPackFor,
  runReplyGuardrails,
} from "@/server/guardrails";
import { parseButtonForm } from "@/server/posts/button";
import {
  LOCAL_POST_SUMMARY_MAX,
  localPostPayloadSchema,
} from "@/server/posts/payload";
import { createPostActions } from "@/server/posts/series-store";
import { readPostSchedule } from "@/server/posts/schedule-input";
import { readPostTopic } from "@/server/posts/topic-input";
import { guardSubjectFor, POST_TOPIC_LABEL } from "@/server/posts/topic";
import { canDraftPostsWithAi } from "@/server/posts/draft-quota";
import { GBP_POST_DRAFT_JOB } from "@/server/posts/draft-job";
import { normalizeDraftBrief } from "@/server/posts/draft-model";
import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";
import { isLlmConfigured } from "@/server/llm/config";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * Owner drafts a STANDARD Google local post. Creates an Action awaiting
 * approval — never sends. Blocked when posts capability is unsupported.
 */
export async function createLocalPostDraftAction(
  formData: FormData
): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const business = workspace.business;

  const provider = getGbpProvider();
  if (!provider || provider.capabilities().posts !== "supported") {
    redirect("/automation?posts=soon");
  }

  const target = await loadGbpTarget(business.id);
  if (!target) {
    redirect("/tools/posts?error=" + encodeURIComponent("Connect Google first"));
  }

  const planned = readPostSchedule(formData);
  if (!planned.ok) {
    redirect(`/tools/posts?error=${encodeURIComponent(planned.error)}`);
  }
  const { dates } = planned;

  const topic = readPostTopic(formData);
  if (!topic.ok) {
    redirect(`/tools/posts?error=${encodeURIComponent(topic.error)}`);
  }
  if (topic.topicType !== "STANDARD" && dates.length > 1) {
    // One offer/event has one set of dates; repeating it would mislead customers.
    redirect(
      `/tools/posts?error=${encodeURIComponent("Offers and events can't repeat. Clear Repeat or switch back to an update.")}`
    );
  }

  const button = parseButtonForm({
    rawType: formData.get("callToActionType"),
    rawUrl: formData.get("callToActionUrl"),
    topicType: topic.topicType,
    hasPhone: Boolean(business.location?.phone),
  });
  if (!button.ok) {
    redirect(`/tools/posts?error=${encodeURIComponent(button.error)}`);
  }
  const base = {
    summary: formData.get("summary"),
    callToActionUrl: button.url,
    callToActionType: button.type,
    topicType: topic.topicType,
    event: topic.event,
    offer: topic.offer,
    imageUrl: formData.get("imageUrl"),
    photoMediaName: formData.get("photoMediaName"),
  };
  const seriesId = dates.length > 1 ? randomUUID() : undefined;
  const payloads = dates.map((date, i) =>
    localPostPayloadSchema.safeParse({
      ...base,
      scheduledFor: date ? date.toISOString() : null,
      ...(seriesId
        ? { seriesId, seriesIndex: i + 1, seriesTotal: dates.length }
        : {}),
    })
  );
  const firstPayload = payloads[0];
  if (!firstPayload?.success) {
    const msg =
      firstPayload?.error.issues[0]?.message ??
      `Write a post under ${LOCAL_POST_SUMMARY_MAX} characters`;
    redirect(`/tools/posts?error=${encodeURIComponent(msg)}`);
  }

  const guard = runReplyGuardrails({
    text: firstPayload.data.summary,
    pack: guardrailPackFor(business.category),
    subject: guardSubjectFor(topic.topicType),
  });
  if (!guard.ok) {
    redirect(
      `/tools/posts?error=${encodeURIComponent(formatReplyGuardrailError(guard))}`
    );
  }

  const valid = payloads.flatMap((p) => (p.success ? [p.data] : []));
  const batch = seriesId ?? String(Date.now());
  const noun =
    topic.topicType === "STANDARD"
      ? "Google post"
      : `Google ${POST_TOPIC_LABEL[topic.topicType].toLowerCase()}`;
  const title = valid[0]?.scheduledFor ? `Schedule ${noun}` : `Publish ${noun}`;

  const actionIds = await createPostActions({
    businessId: business.id,
    externalRef: target.externalRef,
    title,
    batch,
    payloads: valid,
  });

  if (seriesId) {
    redirect(`/tools/calendar?created=${actionIds.length}`);
  }
  redirect(`/actions/${actionIds[0]}`);
}

/**
 * Owner asks the Post Agent to write the post(s). The composer's text box is an
 * optional idea; schedule/repeat fields decide how many posts (one per date).
 * Queues a background job (no model call on the request) and returns at once;
 * the drafts appear as AWAITING_APPROVAL actions. Nothing is ever sent here.
 */
export async function draftPostsWithAiAction(
  formData: FormData
): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const business = workspace.business;

  const provider = getGbpProvider();
  if (!provider || provider.capabilities().posts !== "supported") {
    redirect("/automation?posts=soon");
  }
  if (!isLlmConfigured()) {
    redirect(
      `/tools/posts?error=${encodeURIComponent("AI drafting is not switched on yet")}`
    );
  }

  const target = await loadGbpTarget(business.id);
  if (!target) {
    redirect("/tools/posts?error=" + encodeURIComponent("Connect Google first"));
  }

  const planned = readPostSchedule(formData);
  if (!planned.ok) {
    redirect(`/tools/posts?error=${encodeURIComponent(planned.error)}`);
  }
  const { dates } = planned;

  const rawTopic = String(formData.get("topic") ?? "").toLowerCase();
  if (rawTopic === "offer" || rawTopic === "event") {
    // Offers and events use only facts the owner typed; the model must not invent them.
    redirect(
      `/tools/posts?error=${encodeURIComponent("AI writes plain updates only. Write the offer or event text yourself, or switch back to an update.")}`
    );
  }

  if (!(await canDraftPostsWithAi(business.id))) {
    redirect(
      `/tools/posts?error=${encodeURIComponent("Daily AI drafting limit reached. Try again tomorrow or write the post yourself.")}`
    );
  }

  const image = localPostPayloadSchema.shape.imageUrl.safeParse(
    formData.get("imageUrl")
  );
  if (!image.success) {
    redirect(
      `/tools/posts?error=${encodeURIComponent(image.error.issues[0]?.message ?? "Check the photo link")}`
    );
  }

  const batch = randomUUID();
  await enqueueJob({
    type: GBP_POST_DRAFT_JOB,
    payload: {
      businessId: business.id,
      brief: normalizeDraftBrief(formData.get("summary")),
      imageUrl: image.data,
      photoMediaName: localPostPayloadSchema.shape.photoMediaName.parse(formData.get("photoMediaName")),
      schedule: dates.map((d) => (d ? d.toISOString() : null)),
      seriesId: dates.length > 1 ? batch : null,
      batch,
      title: dates[0] ? "Schedule Google post" : "Publish Google post",
    },
    idempotencyKey: `${GBP_POST_DRAFT_JOB}:${business.id}:${batch}`,
    maxAttempts: 3,
  });
  kickJobs();

  // `batch` lets the next page show this request's real progress.
  redirect(
    dates[0]
      ? `/tools/calendar?drafting=${dates.length}&batch=${batch}`
      : `/tools/posts?drafting=1&batch=${batch}`
  );
}
