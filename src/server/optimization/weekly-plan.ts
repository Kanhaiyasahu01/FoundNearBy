/**
 * The weekly plan (ADR 0036): four habits that keep a listing active, counted from real data and
 * reset every Monday. Pure: no database, no Google. Home and the worker scan BOTH use
 * `weekStartOf`, so a week can never be "done" in one place and "not done" in the other.
 */

/** A week counts as on track when this many of the four habits are done. */
export const WEEK_ON_TRACK = 3;
/** How many habits a week has. */
export const WEEKLY_ITEM_COUNT = 4;
/** Weeks of history kept for "weeks in a row". */
export const WEEKS_KEPT = 12;

/**
 * Score checks that the weekly plan already shows as habits. The "other fixes" list leaves them
 * out so the same job never appears twice on one card; the score and its full page still count them.
 */
export const WEEKLY_COVERED_RULES: readonly string[] = [
  "review_replies",
  "review_stale",
  "review_recent",
  "photo_fresh",
  "post_fresh",
  "post_volume",
];

const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Wall-clock parts of an instant in a time zone. */
function localParts(instant: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: parts.weekday,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** How far the zone is ahead of UTC at an instant, in milliseconds. */
function offsetMs(instant: Date, timeZone: string): number {
  const p = localParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * When the week containing `now` began: Monday 00:00 in the business's time zone. `key` is that
 * Monday's local date (`YYYY-MM-DD`), the id of the week in stored history. Pure.
 */
export function weekStartOf(now: Date, timeZone: string): { start: Date; key: string } {
  const p = localParts(now, timeZone);
  const sinceMonday = WEEKDAY_INDEX[p.weekday] ?? 0;
  // Monday 00:00 local, written as if it were UTC; then moved to the real instant (twice, so a
  // zone that changes its offset on that day still lands on local midnight).
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day - sinceMonday);
  let instant = asIfUtc - offsetMs(new Date(asIfUtc), timeZone);
  instant = asIfUtc - offsetMs(new Date(instant), timeZone);
  return { start: new Date(instant), key: new Date(asIfUtc).toISOString().slice(0, 10) };
}

export type WeeklyItemKey = "replies" | "review" | "photo" | "post";

export type WeeklyItem = {
  key: WeeklyItemKey;
  title: string;
  /** One sentence: what we saw, or what to do. */
  detail: string;
  done: boolean;
  /** Score points doing it adds today (0 when done, or when it does not move the score directly). */
  points: number;
  label: string;
  href: string;
};

export type WeeklyPlan = {
  /** `locked`: the listing is not verified, so there is no plan yet (and no missed weeks). */
  state: "locked" | "active";
  items: readonly WeeklyItem[];
  done: number;
  total: number;
  onTrack: boolean;
};

export type WeeklyPlanInput = {
  /** True while Google does not show the listing as verified. */
  locked: boolean;
  /** Reviews that have waited more than 2 days without a reply. */
  unansweredOverTwoDays: number;
  /** Reply drafts waiting for the owner's OK. */
  repliesWaitingForOwner: number;
  /** The review link was opened this week (by anyone, the owner included). */
  reviewLinkOpenedThisWeek: boolean;
  newReviewsThisWeek: number;
  /** A photo of the owner's went out or is on Google since the week began. */
  photoThisWeek: boolean;
  /** A post went out, or is live on Google, since the week began. */
  postThisWeek: boolean;
  /** A post the owner APPROVED is scheduled to go live this week (they did their part; it just has not gone out yet). */
  postScheduledThisWeek?: boolean;
  /** Posts prepared and waiting for the owner's OK. A post goes live only after the owner approves it. */
  postsWaitingForOwner?: number;
  /** Points by failing score check, so a row can show what it adds. */
  gains: Readonly<Record<string, number>>;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The four habits for this week and which are done. Pure. */
export function buildWeeklyPlan(input: WeeklyPlanInput): WeeklyPlan {
  if (input.locked) return { state: "locked", items: [], done: 0, total: WEEKLY_ITEM_COUNT, onTrack: false };

  const repliesDone = input.unansweredOverTwoDays === 0;
  const reviewDone = input.reviewLinkOpenedThisWeek || input.newReviewsThisWeek > 0;
  const drafts = input.repliesWaitingForOwner;

  // The post habit: done when a post went out, or the owner has APPROVED one scheduled for this week. A post that
  // only waits for their OK is not done (nothing is live, and it will not be until they approve it), and says so.
  const postsWaiting = input.postsWaitingForOwner ?? 0;
  const postDone = input.postThisWeek || Boolean(input.postScheduledThisWeek);
  const reviewPosts = !postDone && postsWaiting > 0;

  const items: WeeklyItem[] = [
    {
      key: "replies",
      title: "Reply to your reviews",
      detail: repliesDone
        ? drafts > 0
          ? `Up to date. ${plural(drafts, "new reply is", "new replies are")} ready for your OK.`
          : "No review is waiting for a reply."
        : `${plural(input.unansweredOverTwoDays, "review has", "reviews have")} waited over 2 days${drafts > 0 ? `; ${plural(drafts, "draft needs", "drafts need")} your OK` : ""}.`,
      done: repliesDone,
      points: repliesDone ? 0 : (input.gains.review_replies ?? 0) + (input.gains.review_stale ?? 0),
      label: drafts > 0 ? "Review replies" : "Reply",
      href: "/reviews",
    },
    {
      key: "review",
      title: "Ask for a review",
      // Worded as what we can see: a link open is not proof a customer was asked.
      detail: input.newReviewsThisWeek > 0
        ? `You got ${plural(input.newReviewsThisWeek, "new review", "new reviews")} this week.`
        : input.reviewLinkOpenedThisWeek
          ? "Your review link was opened this week."
          : "Share your review link with a customer. New reviews build your score over time.",
      done: reviewDone,
      points: 0,
      label: "Get a review",
      href: "/tools/reviews",
    },
    {
      key: "photo",
      title: "Add a photo",
      detail: input.photoThisWeek ? "You added a photo this week." : "Add one new photo of your place, your work or your team.",
      done: input.photoThisWeek,
      points: input.photoThisWeek ? 0 : (input.gains.photo_fresh ?? 0),
      label: "Upload photo",
      href: "/tools/photos",
    },
    {
      key: "post",
      title: "Post an update",
      detail: input.postThisWeek
        ? "You posted this week."
        : input.postScheduledThisWeek
          ? "A post you approved is scheduled for this week."
          : reviewPosts
            ? `${plural(postsWaiting, "post is", "posts are")} ready for your OK. A post goes live only after you approve it.`
            : "One short update keeps your Google profile looking active.",
      done: postDone,
      points: postDone ? 0 : (input.gains.post_fresh ?? 0),
      label: reviewPosts ? "Review posts" : "Write a post",
      href: reviewPosts ? "/tools/ready" : "/tools/posts",
    },
  ];

  const done = items.filter((item) => item.done).length;
  return { state: "active", items, done, total: WEEKLY_ITEM_COUNT, onTrack: done >= WEEK_ON_TRACK };
}

/** One recorded week: its Monday (`YYYY-MM-DD`) and how many habits were done at best. */
export type WeekRecord = { start: string; done: number };

/**
 * Add this week's result to the history. A week keeps its BEST count (a new unanswered review on
 * Friday must not undo a week that was already on track on Wednesday). Oldest first, capped.
 */
export function recordWeek(weeks: readonly WeekRecord[], key: string, done: number): WeekRecord[] {
  const others = weeks.filter((w) => w.start !== key);
  const existing = weeks.find((w) => w.start === key);
  const best = Math.max(done, existing?.done ?? 0);
  return [...others, { start: key, done: best }].sort((a, b) => a.start.localeCompare(b.start)).slice(-WEEKS_KEPT);
}

/**
 * Weeks in a row on track (3 of 4 or better). One missed week does not break it; two in a row do.
 * The week in progress counts only once it is on track and is never a miss. A week with no record
 * (a locked or unscanned week) is skipped, not counted as a miss. Pure.
 */
export function weeksInARow(weeks: readonly WeekRecord[], currentKey: string): number {
  let streak = 0;
  let misses = 0;
  for (const week of [...weeks].sort((a, b) => b.start.localeCompare(a.start))) {
    const onTrack = week.done >= WEEK_ON_TRACK;
    if (week.start === currentKey && !onTrack) continue;
    if (onTrack) {
      streak += 1;
      misses = 0;
    } else {
      misses += 1;
      if (misses >= 2) break;
    }
  }
  return streak;
}
