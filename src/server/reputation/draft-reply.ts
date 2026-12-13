import "server-only";

import { z } from "zod";
import type { BusinessSnapshot } from "@/server/business/access";
import type { GbpReview } from "@/server/channels/gbp/types";
import { guardrailPackFor, packPromptNotes } from "@/server/guardrails";
import { runReplyGuardrails } from "@/server/guardrails/reply";
import { withoutPlaceholderSentences } from "@/server/guardrails/placeholders";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import { REVIEW_REPLY_MAX } from "@/server/reputation/payload";
import {
  detectLanguage,
  languageInstruction,
  originalReviewText,
  replyInWrongLanguage,
} from "@/server/reputation/review-language";
import {
  applySignOff,
  EMPTY_VOICE,
  findTooSimilar,
  wordsForStars,
  type BrandVoice,
} from "@/server/reputation/voice";

const draftSchema = z.object({
  reply: z.string().min(1).max(REVIEW_REPLY_MAX),
  reviewEnglish: z.string().max(REVIEW_REPLY_MAX).optional(),
  replyEnglish: z.string().max(REVIEW_REPLY_MAX).optional(),
});

const draftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "reviewEnglish", "replyEnglish"],
  properties: {
    reply: {
      type: "string",
      description: `A polite review reply under ${REVIEW_REPLY_MAX} characters, in the review's language`,
    },
    reviewEnglish: { type: "string", description: "The review in plain English; empty when it is already English" },
    replyEnglish: { type: "string", description: "The reply in plain English; empty when it is already English" },
  },
} as const;

/** How many earlier replies the AI is shown, so it does not write the same one again. */
const AVOID_SHOWN = 4;

export type DraftedReply = {
  reply: string;
  agentRunId: string;
  /** True when it is still a lot like an earlier reply after one more try: the owner should read it before it goes. */
  tooSimilar: boolean;
  /** The review's language, such as "Tamil" or "Hinglish". */
  language: string;
  /** What the review and the reply say in English, for an owner who does not read the language; null when English. */
  reviewEnglish: string | null;
  replyEnglish: string | null;
  /** Why the owner must read it before it goes: still the wrong language, or its meaning fails the reply checks. */
  holdReason: "language" | "wording" | null;
};

/**
 * Ask the Reputation Agent for a draft reply. Uses only canonical business
 * facts plus the review text — never invents offers, credentials, or claims.
 * The result is still a draft: callers create an Action for owner approval.
 *
 * It answers in the language and script the customer wrote in, follows the owner's brand voice (tone,
 * sign-off, a few words to use), and avoids sounding like the replies already given: one more try if
 * it is too alike, and a flag if it still is, so such a reply never goes out without a read.
 */
export async function draftReviewReply(input: {
  business: BusinessSnapshot;
  review: GbpReview;
  /** The owner's style note for this star rating (one line, already trimmed). Tone only. */
  tone?: string | null;
  /** The owner's brand voice for every reply. */
  voice?: BrandVoice;
  /** Replies already given (and drafts made in this pass), newest first, to keep this one different. */
  earlierReplies?: readonly string[];
}): Promise<DraftedReply> {
  const { business, review } = input;
  const voice = input.voice ?? EMPTY_VOICE;
  const earlier = input.earlierReplies ?? [];
  const services = business.services.map((s) => s.name).join(", ") || "not listed";
  const city = business.location?.city ?? "unknown";
  const words = wordsForStars(voice, review.starRating);
  const comment = review.comment ? originalReviewText(review.comment) : null;
  const language = detectLanguage(comment ?? "");
  const pack = guardrailPackFor(business.category);

  async function attempt(rejected: string | null) {
    const avoid = earlier.slice(0, AVOID_SHOWN);
    const result = await generateStructured({
      businessId: business.id,
      kind: AGENT_KIND.REPUTATION_REVIEW_REPLY,
      schemaName: "review_reply",
      jsonSchema: draftJsonSchema,
      schema: draftSchema,
      summary: `Draft reply for review ${review.reviewId}`,
      system: [
        "You draft Google Business Profile review replies for an Indian local business.",
        "Use only the business facts and the customer review provided.",
        "Do not invent discounts, credentials, medical claims, or facts not given.",
        "Be warm, concise, and professional.",
        "Never write a placeholder such as [Phone Number].",
        "Do not end with a line asking the customer to call, phone, email, contact or get in touch. Stop once you have answered what they said.",
        "Write the reply in the same language and script as the review: Hindi in Devanagari for a Devanagari review, Hinglish (Hindi in English letters) for a Hinglish review, English for English, and the same for other Indian languages.",
        "With no written comment, reply in English.",
        comment ? languageInstruction(language) : null,
        // Only with a written review: with none there is nothing specific to mention, and inventing it breaks the rule above.
        comment
          ? "Mention something specific the customer said, so the reply could not be pasted under another review."
          : "The customer left only a star rating: thank them warmly and do not claim to know anything about their visit.",
        // The sign-off is added in code, so the model must not write one of its own.
        voice.signOff ? "Do not add a sign-off or signature line; one is added for you." : null,
        `Keep the reply under ${REVIEW_REPLY_MAX} characters.`,
        ...packPromptNotes(pack, "reply"),
      ]
        .filter((line): line is string => line !== null)
        .join(" "),
      user: [
        `Business name: ${business.name}`,
        `Category: ${business.category}`,
        `City: ${city}`,
        `Services: ${services}`,
        `Star rating: ${review.starRating ?? "unknown"}`,
        `Reviewer: ${review.reviewerDisplayName ?? "Customer"}`,
        `Review: ${comment ?? "(no written comment)"}`,
        // Style only: the rules above (no invented facts, the category pack) still win.
        voice.tone ? `Owner's brand voice (tone and wording only): ${voice.tone}` : null,
        input.tone
          ? `Owner's style notes for this rating (tone and wording only): ${input.tone}`
          : null,
        words.length > 0
          ? `Words that suit this business: ${words.join(", ")}. Use at most one of them, only where it fits naturally; never force one in.`
          : null,
        avoid.length > 0
          ? `Replies already given, do not repeat their wording or structure:\n${avoid.map((r) => `- ${r.replace(/\s+/g, " ").slice(0, 200)}`).join("\n")}`
          : null,
        rejected
          ? `${rejected}`
          : null,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    });
    const written = withoutPlaceholderSentences(result.data.reply);
    const foreign = language.name !== "English" && comment !== null;
    return {
      written,
      reply: applySignOff(written, voice.signOff),
      reviewEnglish: foreign ? result.data.reviewEnglish?.trim() || null : null,
      replyEnglish: foreign ? result.data.replyEnglish?.trim() || null : null,
      agentRunId: result.agentRunId,
    };
  }

  const similarity = { signOff: voice.signOff, reviewerName: review.reviewerDisplayName };
  const wrongLanguage = (written: string) => comment !== null && replyInWrongLanguage(language, written);
  const copied = (reply: string) => Boolean(findTooSimilar(reply, earlier, similarity));
  const short = (text: string) => text.replace(/\s+/g, " ").slice(0, 300);

  let draft = await attempt(null);
  if (wrongLanguage(draft.written)) {
    draft = await attempt(`Your last attempt was not in ${language.name}. ${languageInstruction(language)}`);
  } else if (copied(draft.reply)) {
    draft = await attempt(
      `Your last attempt was too close to an earlier reply. Write it differently, in new words and a new shape:\n- ${short(draft.reply)}`
    );
  }

  // The reply checks read English, so a reply in another language is checked through its English meaning.
  const meaningFails =
    draft.replyEnglish !== null &&
    !runReplyGuardrails({ text: draft.replyEnglish, pack, reviewerName: review.reviewerDisplayName }).ok;

  return {
    reply: draft.reply,
    agentRunId: draft.agentRunId,
    tooSimilar: copied(draft.reply),
    language: language.name,
    reviewEnglish: draft.reviewEnglish,
    replyEnglish: draft.replyEnglish,
    holdReason: wrongLanguage(draft.written) ? "language" : meaningFails ? "wording" : null,
  };
}
