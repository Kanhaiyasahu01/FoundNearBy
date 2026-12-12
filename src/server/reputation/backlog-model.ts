/** A review older than this many days is "backlog": still worth a reply, but not urgent. */
export const BACKLOG_AGE_DAYS = 7;
/** At most this many backlog replies are drafted per business per 24 hours, so a long list of old reviews never floods the owner or Google. */
export const BACKLOG_PER_DAY = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The part of a review the drip needs. */
export type DripReview = { reviewId: string; createTime: string | null };

/** True when the review is older than the backlog age. A review with no date counts as new (it is never held back). */
export function isBacklog(createTime: string | null, now: Date): boolean {
  if (!createTime) return false;
  const created = Date.parse(createTime);
  if (Number.isNaN(created)) return false;
  return now.getTime() - created > BACKLOG_AGE_DAYS * DAY_MS;
}

/**
 * Which reviews to draft a reply for on this pass. New reviews all get one, newest first, because a
 * quick reply is the point. Old reviews (backlog) are drafted only up to the day's quota, newest
 * first, and the rest wait for a later pass, so a business that connects with forty unanswered
 * reviews gets them answered a few a day instead of all at once. `backlogToday` is how many backlog
 * drafts were already made in the last 24 hours. Pure.
 */
export function planReviewDrafts<T extends DripReview>(input: {
  reviews: readonly T[];
  backlogToday: number;
  now: Date;
}): { draft: T[]; waiting: number } {
  const newestFirst = [...input.reviews].sort((a, b) => (b.createTime ?? "").localeCompare(a.createTime ?? ""));
  const fresh = newestFirst.filter((review) => !isBacklog(review.createTime, input.now));
  const old = newestFirst.filter((review) => isBacklog(review.createTime, input.now));
  const room = Math.max(BACKLOG_PER_DAY - input.backlogToday, 0);
  return { draft: [...fresh, ...old.slice(0, room)], waiting: Math.max(old.length - room, 0) };
}
