/** Lowest star rating the owner may turn into a post. */
export const SPOTLIGHT_MIN_STARS = 4;
/** Longest review we quote whole; we never trim a customer's words. */
export const SPOTLIGHT_QUOTE_MAX = 500;

export type ReviewSpotlightInput = {
  starRating: number | null;
  comment: string | null;
  reviewerName: string | null;
};

export type ReviewSpotlight =
  | { ok: true; summary: string }
  | { ok: false; reason: string };

/** Google machine-translates some reviews and appends the original text. */
function cleanComment(raw: string): string {
  const withoutOriginal = raw.split(/\(Original\)/i)[0] ?? raw;
  return withoutOriginal
    .replace(/\(Translated by Google\)/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“”']+|["“”']+$/g, "")
    .trim();
}

/**
 * Turn a happy review into the text of a Google post: the customer's own
 * words, quoted whole, credited by their public name. Pure and deterministic:
 * no model writes or rephrases a customer's words, and a review too long to
 * quote in full is refused rather than shortened. Guardrails still run on the
 * result (promo, phone, hashtags, regulated-category rules) at draft and
 * approve time.
 */
export function buildReviewSpotlight(input: ReviewSpotlightInput): ReviewSpotlight {
  const stars = input.starRating ?? 0;
  if (stars < SPOTLIGHT_MIN_STARS) {
    return { ok: false, reason: "Only 4 and 5 star reviews can become a post" };
  }
  const quote = cleanComment(input.comment ?? "");
  if (!quote) {
    return { ok: false, reason: "This review has no written comment to share" };
  }
  if (quote.length > SPOTLIGHT_QUOTE_MAX) {
    return {
      ok: false,
      reason: `This review is longer than ${SPOTLIGHT_QUOTE_MAX} characters. We never shorten a customer's words; write your own post instead`,
    };
  }
  const name = input.reviewerName?.replace(/\s+/g, " ").trim() || "A customer";
  return {
    ok: true,
    summary: `“${quote}”\n\n— ${name}, ${Math.round(stars)}★ Google review`,
  };
}
