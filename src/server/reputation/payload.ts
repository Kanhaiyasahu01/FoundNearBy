import { z } from "zod";

/** Google's practical soft limit for review replies. */
export const REVIEW_REPLY_MAX = 4096;

/**
 * Who created the draft. Both paths share the same Action spine: agent drafts
 * still need owner approval; owners can also write the reply themselves.
 */
export const proposedBySchema = z.enum(["agent", "owner"]);
export type ProposedBy = z.infer<typeof proposedBySchema>;

/** Stored proposal for a review-reply action (what the owner sees and can edit). */
export const reviewReplyPayloadSchema = z.object({
  reviewName: z.string().min(1),
  reviewId: z.string().min(1),
  starRating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable(),
  reviewComment: z.string().nullable(),
  reviewerDisplayName: z.string().nullable(),
  /** Draft reply text (agent or owner). */
  reply: z.string().min(1).max(REVIEW_REPLY_MAX),
  proposedBy: proposedBySchema,
  /**
   * Where the text came from: an AI draft, the owner's saved template, or a
   * generic stub (the AI was off or failed). Only an AI draft or the template can
   * ever be sent without a tap, and only when the star rule says so (ADR 0029).
   * Absent on older actions.
   */
  replySource: z.enum(["ai", "template", "stub"]).optional(),
  /**
   * True when the AI draft is still a lot like a reply already given, even after a second try. Such a
   * reply waits for the owner's tap instead of going out on its own. Absent on older actions.
   */
  tooSimilar: z.boolean().optional(),
  /** The review's language, and what the review and the AI draft say in English. Absent for English and on older actions. */
  language: z.string().max(40).optional(),
  reviewEnglish: z.string().max(REVIEW_REPLY_MAX).optional(),
  replyEnglish: z.string().max(REVIEW_REPLY_MAX).optional(),
  /** Why it waits for the owner even under automatic sending: wrong language, or its meaning fails the reply checks. */
  holdReason: z.enum(["language", "wording"]).optional(),
  /** True for a reply to an old review, drafted under the daily backlog quota (see `backlog-model.ts`). Absent on older actions. */
  backlog: z.boolean().optional(),
});
export type ReviewReplyPayload = z.infer<typeof reviewReplyPayloadSchema>;

/** Frozen snapshot the worker may send — reply text only plus identity of the review. */
export const approvedReviewReplySchema = z.object({
  reviewName: z.string().min(1),
  reply: z.string().min(1).max(REVIEW_REPLY_MAX),
});
export type ApprovedReviewReply = z.infer<typeof approvedReviewReplySchema>;

export type ReplyValueResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/** Validate an owner-edited review reply before freezing it on the action. */
export function parseReplyValue(raw: string): ReplyValueResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Write a short reply before approving" };
  if (trimmed.length > REVIEW_REPLY_MAX) {
    return { ok: false, error: `Keep the reply under ${REVIEW_REPLY_MAX} characters` };
  }
  return { ok: true, value: trimmed };
}
