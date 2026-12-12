import "server-only";

import {
  formatReplyGuardrailError,
  runReplyGuardrails,
  type GuardrailPack,
} from "@/server/guardrails";
import { effectiveButton, type PostButton } from "@/server/posts/button";
import { guardSubjectFor } from "@/server/posts/topic";
import {
  approvedLocalPostSchema,
  type ApprovedLocalPost,
  localPostPayloadSchema,
} from "@/server/posts/payload";

/**
 * Validate a post proposal and freeze it for sending (optionally with an owner
 * edit). Shared by single approve, approve-series and the autopilot's policy
 * approval so all apply the same schema, guardrails and schedule rules. `runAt` is set only for a future time.
 */
export function freezeLocalPost(
  rawPayload: unknown,
  edited: string | null,
  pack: GuardrailPack,
  /**
   * The photo chosen on the approval screen, replacing the drafted one (null removes it). Omit to
   * keep what was drafted. `photoMediaName` is the photo's Google name when it came from the listing.
   */
  photo?: { imageUrl: string | null; photoMediaName: string | null },
  /**
   * The button chosen on the approval screen, replacing the drafted one (type null removes it). Omit to
   * keep what was drafted. An OFFER post never carries a button: Google ignores it.
   */
  button?: { type: PostButton | null; url: string | null }
):
  | {
      ok: true;
      approved: ApprovedLocalPost;
      runAt: Date | undefined;
    }
  | { ok: false; error: string } {
  const proposal = localPostPayloadSchema.safeParse(rawPayload);
  if (!proposal.success) return { ok: false, error: "This post is no longer valid" };
  const chosen = effectiveButton(
    button ?? { type: proposal.data.callToActionType, url: proposal.data.callToActionUrl }
  );
  const kept = proposal.data.topicType === "OFFER" ? null : chosen;
  const frozen = approvedLocalPostSchema.safeParse({
    summary: edited && edited.trim() ? edited.trim() : proposal.data.summary,
    callToActionUrl: kept?.url ?? null,
    callToActionType: kept?.type ?? null,
    topicType: proposal.data.topicType,
    event: proposal.data.event,
    offer: proposal.data.offer,
    imageUrl: photo ? photo.imageUrl : (proposal.data.imageUrl ?? null),
    // The Google name only travels with a photo; it is dropped when the photo is removed or replaced by a link.
    photoMediaName: (photo ? photo.imageUrl && photo.photoMediaName : proposal.data.imageUrl && proposal.data.photoMediaName) || null,
    scheduledFor: proposal.data.scheduledFor ?? null,
    seriesId: proposal.data.seriesId,
    seriesIndex: proposal.data.seriesIndex,
    seriesTotal: proposal.data.seriesTotal,
  });
  if (!frozen.success) {
    return { ok: false, error: "Check the post text and try again" };
  }
  const guard = runReplyGuardrails({
    text: frozen.data.summary,
    pack,
    subject: guardSubjectFor(frozen.data.topicType),
  });
  if (!guard.ok) return { ok: false, error: formatReplyGuardrailError(guard) };
  const scheduledAt =
    frozen.data.scheduledFor != null ? new Date(frozen.data.scheduledFor) : null;
  const runAt =
    scheduledAt &&
    !Number.isNaN(scheduledAt.getTime()) &&
    scheduledAt.getTime() > Date.now() + 30_000
      ? scheduledAt
      : undefined;
  return { ok: true, approved: frozen.data, runAt };
}
