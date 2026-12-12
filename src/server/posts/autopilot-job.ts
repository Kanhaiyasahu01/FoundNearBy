import "server-only";

import { z } from "zod";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { loadBusinessSnapshot } from "@/server/business/access";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { guardrailPackFor } from "@/server/guardrails";
import { PermanentJobError, type JobContext } from "@/server/jobs/types";
import { listOwnGooglePhotos, loadUsedPhotoNames } from "@/server/media/own-photos";
import { chooseDraftPhotos, matchingTag } from "@/server/media/photo-pick";
import { isLlmConfigured } from "@/server/llm/config";
import { planAutopilotSlots } from "@/server/posts/autopilot-model";
import {
  loadAutopilotState,
  loadPostAutopilot,
  markPostAutopilotRan,
} from "@/server/posts/autopilot-store";
import { selectDraftPosts } from "@/server/posts/draft-model";
import { defaultButton } from "@/server/posts/button";
import { saveAgentPostDrafts } from "@/server/posts/draft-save";
import { draftPostTexts } from "@/server/posts/draft-posts";
import { canDraftPostsWithAi } from "@/server/posts/draft-quota";
import { automationPolicyAllowsPosts } from "@/server/posts/autopilot-policy";

/** Keep the business's upcoming Google posts topped up (auto posting). */
export const POST_AUTOPILOT_JOB = "posts.autopilot";

const payloadSchema = z.object({ businessId: z.string().min(1) });

/**
 * `posts.autopilot`: top up the scheduled posts to the owner's chosen number.
 *
 * Goes through the same seams as everything else: the GBP provider adapter
 * (`capabilities().posts`, never a provider name), the LLM gateway, and the
 * action spine. Posts land as `AWAITING_APPROVAL` drafts and always wait for the
 * owner: posts are critical and never auto-approve (ADR 0027). Safe to run
 * repeatedly: the plan only fills what is missing, and keys are derived from
 * the slots.
 */
export async function handlePostAutopilot(
  payload: unknown,
  _ctx: JobContext
): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { businessId } = parsed.data;

  const { config } = await loadPostAutopilot(businessId);
  if (!config.enabled) return;

  // Capability and credentials are checked per run: a backend that cannot post
  // (or a missing key) pauses the autopilot instead of failing the queue.
  if (getGbpProvider()?.capabilities().posts !== "supported") return;
  if (!isLlmConfigured()) return;

  const target = await loadGbpTarget(businessId);
  if (!target) return;
  // An unverified listing cannot publish, so drafting posts for it only spends model calls.
  if (!(await googleAccess(businessId)).allowed) return;
  if (!(await canDraftPostsWithAi(businessId))) return;

  const now = new Date();
  const slots = planAutopilotSlots({
    config,
    state: await loadAutopilotState(businessId),
    now,
  });
  if (slots.length === 0) return;

  const business = await loadBusinessSnapshot(businessId);
  if (!business) throw new PermanentJobError("Business not found");

  const texts = selectDraftPosts(
    await draftPostTexts({ business, count: slots.length, brief: config.brief }),
    slots.length,
    guardrailPackFor(business.category)
  );
  if (texts.length === 0) {
    // Retry: the next sample usually differs. Out of attempts it dead-letters.
    throw new Error("The model returned no usable post drafts");
  }

  // Give each post its own picture from the photos already on the listing: one tagged for the topic when
  // there is one, else a fresh one not used in a recent post. With none to pick, the draft is marked as
  // needing a photo and the owner is asked for it (Home shows "needs a photo").
  const candidates = await listOwnGooglePhotos(businessId, target.organizationId);
  const topic = config.brief?.trim() || null;
  const picks = chooseDraftPhotos({
    count: texts.length,
    candidates: candidates.map((c) => ({ id: c.id, url: c.url, category: c.category, tag: c.tag })),
    usedNames: await loadUsedPhotoNames(businessId, now),
    wantedTag: matchingTag(topic, candidates.map((c) => c.tag)),
    hasTopic: topic !== null,
  });

  const used = slots.slice(0, texts.length);
  // Slot-derived batch: the same plan can never be stored twice.
  const batch = `auto-${used[0].getTime()}`;
  await saveAgentPostDrafts({
    businessId,
    externalRef: target.externalRef,
    title: "Schedule Google post",
    batch,
    seriesId: used.length > 1 ? batch : null,
    schedule: used.map((slot) => slot.toISOString()),
    texts,
    photos: picks.map((pick) => (pick ? { url: pick.url, mediaName: pick.id } : null)),
    photoWanted: { hint: topic },
    button: defaultButton(Boolean(business.location?.phone)),
    autoApprove: await automationPolicyAllowsPosts(businessId),
  });
  await markPostAutopilotRan(businessId, now);
}
