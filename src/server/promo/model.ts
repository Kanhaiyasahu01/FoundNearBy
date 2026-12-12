/**
 * The words on a poster or video made from one review. Pure: no I/O. The quote is always cut from the
 * review itself, so no model can put praise in a customer's mouth.
 */
import { checkPackRules } from "@/server/guardrails/packs";
import type { GuardrailPack } from "@/server/guardrails/types";

/** Reviews a workspace may turn into promos before a plan is needed. */
export const FREE_PROMOS = 1;
/** Only happy reviews are offered. */
export const MIN_PROMO_STARS = 4;

const QUOTE_MAX = 140;

export type PromoCopy = { headline: string; quote: string; caption: string };

/** The review cut into quotable lines: whole sentences, long ones shortened at a word. */
export function quoteOptions(comment: string): string[] {
  // A sentence ends at . ! ? followed by a space, except after a short title such as "Dr.".
  const sentences = comment.replace(/\s+/g, " ").trim().split(/(?<=[.!?।])(?<!\b(?:Dr|Mr|Mrs|Ms|St|Sr|Jr)\.) /);
  return sentences
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8)
    .map((sentence) => (sentence.length <= QUOTE_MAX ? sentence : `${sentence.slice(0, QUOTE_MAX).replace(/\s+\S*$/, "")}…`));
}

/** Claims a promo must never make on the owner's behalf: rankings, numbers and superlatives. */
const OVERCLAIM = /(\d|\bbest\b|\bno\.?\s*1\b|#\s*1|\btop\b|\bguarantee|\bcheapest\b)/i;

function safe(text: string, pack: GuardrailPack): boolean {
  return !OVERCLAIM.test(text) && checkPackRules({ text, pack, subject: "post" }).length === 0;
}

/** Words written without any model. */
export function templateCopy(businessName: string, comment: string): PromoCopy {
  return {
    headline: "Kind words from our customers",
    quote: quoteOptions(comment)[0] ?? comment.trim().slice(0, QUOTE_MAX),
    caption: `Thank you for the kind words! Visit ${businessName}.`,
  };
}

/** Keep each model line only if it is safe to publish; anything else falls back to the template. */
export function checkedCopy(draft: PromoCopy, businessName: string, comment: string, pack: GuardrailPack): PromoCopy {
  const fallback = templateCopy(businessName, comment);
  const headline = draft.headline.trim();
  const caption = draft.caption.trim();
  // The model picks a line by its text; only an exact line of the review is accepted.
  const quote = quoteOptions(comment).find((line) => line === draft.quote.trim());
  return {
    headline: headline.length >= 3 && headline.length <= 48 && safe(headline, pack) ? headline : fallback.headline,
    quote: quote ?? fallback.quote,
    caption: caption.length >= 3 && caption.length <= 200 && safe(caption, pack) ? caption : fallback.caption,
  };
}
