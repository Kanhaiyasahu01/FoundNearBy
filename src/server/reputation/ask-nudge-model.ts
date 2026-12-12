/**
 * Whether FoundNearBy should remind the owner, this week, to ask customers for reviews. Reviews are
 * the strongest thing an owner can grow, so every week with no ask shows one reminder on Home; it
 * disappears the moment the owner sends an ask or the review link or QR is opened, and returns the
 * next week. Nothing shows for a listing that is not verified or has no review link yet. Pure.
 */
export function needsReviewAskNudge(input: {
  /** The listing may use Google features (verified), and a review link can exist. */
  ready: boolean;
  /** Start of the current week (the same week as the weekly plan). */
  weekStart: Date;
  /** When the owner last sent a ready message, or null. */
  lastSentAt: Date | null;
  /** When the review link or QR was last opened, or null. */
  lastClickedAt: Date | null;
}): boolean {
  if (!input.ready) return false;
  const since = input.weekStart.getTime();
  const askedThisWeek = (input.lastSentAt?.getTime() ?? 0) >= since || (input.lastClickedAt?.getTime() ?? 0) >= since;
  return !askedThisWeek;
}
