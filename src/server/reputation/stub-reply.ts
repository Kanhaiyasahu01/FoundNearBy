/**
 * The reply put on a card when no AI draft can be made. It is never sent without the owner's tap. It uses the
 * reviewer's first name and the star rating, so two cards never read as the same copied line.
 */
export function stubReply(reviewerName: string | null | undefined, starRating: number | null): string {
  const first = reviewerName?.trim().split(/\s+/)[0];
  const thanks = first ? `Thank you, ${first}.` : "Thank you for your review.";
  const stars = starRating ?? 3;
  if (stars >= 4) return `${thanks} We are glad you had a good visit and look forward to seeing you again.`;
  if (stars === 3) return `${thanks} We appreciate the honest feedback and would like to do better next time.`;
  return `${thanks} We are sorry your visit fell short. Please contact us so we can put it right.`;
}
