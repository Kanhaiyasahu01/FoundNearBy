import "server-only";

import { z } from "zod";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { loadBusinessSnapshot } from "@/server/business/access";
import { guardrailPackFor } from "@/server/guardrails";
import { PermanentJobError, type JobContext } from "@/server/jobs/types";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { selectDraftPosts } from "@/server/posts/draft-model";
import { draftPostTexts } from "@/server/posts/draft-posts";
import { listOwnGooglePhotos, loadUsedPhotoNames } from "@/server/media/own-photos";
import { chooseDraftPhotos, matchingTag } from "@/server/media/photo-pick";
import { defaultButton } from "@/server/posts/button";
import { saveAgentPostDrafts } from "@/server/posts/draft-save";
import {
  LOCAL_POST_SUMMARY_MAX,
  localPostPayloadSchema,
} from "@/server/posts/payload";
import { POST_SERIES_MAX } from "@/server/posts/recurrence";

/** Write varied post drafts with the Post Agent and queue them for approval. */
export const GBP_POST_DRAFT_JOB = "gbp.post.draft";

const payloadSchema = z.object({
  businessId: z.string().min(1),
  /** Owner's optional idea; already trimmed and bounded when enqueued. */
  brief: z.string().max(LOCAL_POST_SUMMARY_MAX).nullable(),
  /** One publish time (ISO) or null per post wanted; length = post count. */
  schedule: z
    .array(z.string().datetime().nullable())
    .min(1)
    .max(POST_SERIES_MAX),
  seriesId: z.string().min(1).max(64).nullable(),
  /** Stable per submission so a retried job never creates a second set. */
  batch: z.string().min(1).max(64),
  title: z.string().min(1).max(120),
  /** Optional photo the owner picked; attached to every draft in the batch. */
  imageUrl: localPostPayloadSchema.shape.imageUrl,
  /** The Google name of that photo when it came from the listing. */
  photoMediaName: localPostPayloadSchema.shape.photoMediaName,
});

/**
 * `gbp.post.draft`: ask the Post Agent for one post per scheduled slot and
 * store each as an AWAITING_APPROVAL action marked `proposedBy: "agent"`.
 * Idempotent: a repeat run for the same `batch` finds its keys taken and stops.
 * Never sends anything to Google; the owner approves (or edits) every post.
 */
export async function handleGbpPostDraft(
  payload: unknown,
  _ctx: JobContext
): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { businessId, brief, schedule, seriesId, batch, title, imageUrl, photoMediaName } =
    parsed.data;

  const target = await loadGbpTarget(businessId);
  if (!target) return;
  const business = await loadBusinessSnapshot(businessId);
  if (!business) throw new PermanentJobError("Business not found");

  let texts: string[];
  try {
    texts = await draftPostTexts({ business, count: schedule.length, brief });
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) {
      throw new PermanentJobError("AI drafting is not configured");
    }
    // The day's AI calls are used up: stop here (a retry the same day would be refused again).
    if (error instanceof LlmLimitError) {
      throw new PermanentJobError("The daily AI limit for this business is used up. Try again tomorrow.");
    }
    throw error;
  }

  const chosen = selectDraftPosts(
    texts,
    schedule.length,
    guardrailPackFor(business.category)
  );
  if (chosen.length === 0) {
    // Retry: the next sample usually differs. Out of attempts it dead-letters.
    throw new Error("The model returned no usable post drafts");
  }

  // No photo picked by the owner: the agent picks one per post from the photos already on the listing
  // (tag first when the idea names one), or marks the draft as needing a photo. The owner can change
  // or remove it on the approval screen.
  let photos: ({ url: string; mediaName: string | null } | null)[] | undefined;
  if (!imageUrl) {
    const candidates = await listOwnGooglePhotos(businessId, target.organizationId);
    const topic = brief?.trim() || null;
    const picks = chooseDraftPhotos({
      count: chosen.length,
      candidates: candidates.map((c) => ({ id: c.id, url: c.url, category: c.category, tag: c.tag })),
      usedNames: await loadUsedPhotoNames(businessId),
      wantedTag: matchingTag(topic, candidates.map((c) => c.tag)),
      hasTopic: topic !== null,
    });
    photos = picks.map((pick) => (pick ? { url: pick.url, mediaName: pick.id } : null));
  }

  await saveAgentPostDrafts({
    businessId,
    externalRef: target.externalRef,
    title,
    batch,
    seriesId,
    schedule: schedule.slice(0, chosen.length),
    texts: chosen,
    imageUrl,
    photoMediaName,
    photos,
    photoWanted: imageUrl ? null : { hint: brief?.trim() || null },
    button: defaultButton(Boolean(business.location?.phone)),
    // The owner asked for these by hand: they review them, policy or not.
    autoApprove: false,
  });
}
