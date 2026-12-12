import type { GbpPerformanceMetricId } from "@/server/channels/gbp/types";
import { CUSTOMER_ACTIONS_MIN_PREVIOUS } from "@/server/optimization/rules";

/**
 * What an owner sees right after connecting Google: how reviews stand, which services Google lists for the
 * category, where the listing was seen, and a plain message about the trend. Pure: no database, no Google.
 *
 * Honesty rules (the reason this is a separate, tested file):
 * - A "view" is a time the listing was SHOWN, not a person: one person on Search and on Maps counts twice. The
 *   wording says "shown N times", never "N people".
 * - "Calls" are taps on the call button only.
 * - FoundNearBy's work is shown NEXT TO the numbers, never as their cause. No benchmark is used: the only
 *   comparison is the listing against its own previous 28 days.
 * - Too few numbers is "not enough data yet", never a row of zeros, using the SAME threshold as the score's
 *   `customer_actions` check, so the two can never disagree.
 */

// ── Reviews ──────────────────────────────────────────────────────────────────────────────────────

export type ReviewRow = { starRating: number | null; reviewedAt: Date; replyComment: string | null };

export type Stars = 1 | 2 | 3 | 4 | 5;

export type ReviewSnapshot = {
  total: number;
  /** Average of the rated reviews, or null when none is rated. */
  averageRating: number | null;
  /** How many reviews gave each star rating. */
  split: Record<Stars, number>;
  /** Reviews with no reply on Google (drafts waiting for approval are a different thing, counted elsewhere). */
  withoutReply: number;
  oldestWithoutReplyAt: Date | null;
  /** Whole days the oldest unanswered review has waited. */
  oldestWithoutReplyDays: number | null;
};

const DAY_MS = 86_400_000;

/** The review standings from the stored reviews. Pure. */
export function summarizeReviews(rows: readonly ReviewRow[], now: Date): ReviewSnapshot {
  const split: Record<Stars, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let ratedCount = 0;
  let ratedSum = 0;
  for (const row of rows) {
    const stars = row.starRating;
    if (stars !== null && Number.isInteger(stars) && stars >= 1 && stars <= 5) {
      split[stars as Stars] += 1;
      ratedCount += 1;
      ratedSum += stars;
    }
  }

  const unanswered = rows.filter((row) => !row.replyComment);
  const oldest = unanswered.reduce<Date | null>(
    (best, row) => (best === null || row.reviewedAt.getTime() < best.getTime() ? row.reviewedAt : best),
    null
  );

  return {
    total: rows.length,
    averageRating: ratedCount > 0 ? ratedSum / ratedCount : null,
    split,
    withoutReply: unanswered.length,
    oldestWithoutReplyAt: oldest,
    oldestWithoutReplyDays: oldest ? Math.max(0, Math.floor((now.getTime() - oldest.getTime()) / DAY_MS)) : null,
  };
}

// ── Services Google lists for the category ────────────────────────────────────────────────────────

export type ServicesGap = {
  /** How many services Google lists for the listing's categories. */
  offered: number;
  /** How many services the listing shows now. */
  listed: number;
  /** Google's services that the listing does not show under the same name. */
  missing: readonly string[];
};

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Google's service list for the categories next to the listing's own. Null when Google offers none (nothing to
 * compare). Matching is by name, ignoring case and punctuation: a free-form "Home delivery" is NOT matched to
 * "Delivery", so the card must tell the owner to skip any they already list under another name. Pure.
 */
export function servicesGap(menu: { offered: readonly string[]; listed: readonly string[] } | null | undefined): ServicesGap | null {
  if (!menu || menu.offered.length === 0) return null;
  const listed = new Set(menu.listed.map(normalizeName));
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const name of menu.offered) {
    const key = normalizeName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!listed.has(key)) missing.push(name);
  }
  return { offered: seen.size, listed: menu.listed.length, missing };
}

/** A calendar day in UTC, as the Performance API takes it. */
type UtcDay = { year: number; month: number; day: number };

/**
 * A performance range (first and last whole UTC day) as instants: from the first day's midnight up to, NOT
 * including, the midnight after the last day. Used to count FoundNearBy's updates over exactly the days the
 * numbers cover. Pure.
 */
export function rangeToInstants(range: { startDate: UtcDay; endDate: UtcDay }): { from: Date; to: Date } {
  const { startDate, endDate } = range;
  return {
    from: new Date(Date.UTC(startDate.year, startDate.month - 1, startDate.day)),
    to: new Date(Date.UTC(endDate.year, endDate.month - 1, endDate.day + 1)),
  };
}

// ── Performance numbers ───────────────────────────────────────────────────────────────────────────

/** The part of a performance row these helpers read (the dashboard's `PerformanceMetricView` fits). */
export type MetricRow = { metric: GbpPerformanceMetricId; total: number; previous: number | null };

const ACTION_METRICS: readonly GbpPerformanceMetricId[] = ["CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS"];
const SEARCH_METRICS: readonly GbpPerformanceMetricId[] = ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH"];
const MAPS_METRICS: readonly GbpPerformanceMetricId[] = ["BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS"];
const MOBILE_METRICS: readonly GbpPerformanceMetricId[] = ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"];

function sumOf(rows: readonly MetricRow[], metrics: readonly GbpPerformanceMetricId[]): number {
  return rows.filter((row) => metrics.includes(row.metric)).reduce((total, row) => total + row.total, 0);
}

/** The previous-period sum, or null when any needed row has no previous (that read failed or is absent). */
function previousSumOf(rows: readonly MetricRow[], metrics: readonly GbpPerformanceMetricId[]): number | null {
  const wanted = rows.filter((row) => metrics.includes(row.metric));
  if (wanted.length === 0 || wanted.some((row) => row.previous === null)) return null;
  return wanted.reduce((total, row) => total + (row.previous ?? 0), 0);
}

export type ActionTotals = {
  /** Calls, direction requests and website clicks in the last 28 days. */
  current: number;
  /** The same in the 28 days before; null when that read failed. */
  previous: number | null;
  /** The earlier period is big enough to call a change a trend (the score's own threshold). */
  hasTrend: boolean;
  calls: number;
  directions: number;
  websiteClicks: number;
};

/** Customer actions now and before, and whether the comparison means anything yet. Pure. */
export function actionTotals(rows: readonly MetricRow[]): ActionTotals {
  const previous = previousSumOf(rows, ACTION_METRICS);
  return {
    current: sumOf(rows, ACTION_METRICS),
    previous,
    hasTrend: previous !== null && previous >= CUSTOMER_ACTIONS_MIN_PREVIOUS,
    calls: sumOf(rows, ["CALL_CLICKS"]),
    directions: sumOf(rows, ["BUSINESS_DIRECTION_REQUESTS"]),
    websiteClicks: sumOf(rows, ["WEBSITE_CLICKS"]),
  };
}

/** How many times the listing was shown on Google (Search and Maps, phone and computer), now and before. */
export function shownTotals(rows: readonly MetricRow[]): { current: number; previous: number | null } {
  const all = [...SEARCH_METRICS, ...MAPS_METRICS];
  return { current: sumOf(rows, all), previous: previousSumOf(rows, all) };
}

export type ChannelSplit = {
  total: number;
  search: number;
  maps: number;
  /** Whole percentages that add up to 100. */
  searchPercent: number;
  mapsPercent: number;
  mobilePercent: number;
};

/** Where the listing was shown: Search against Maps, and how much of it on phones. Null with nothing shown. Pure. */
export function channelSplit(rows: readonly MetricRow[]): ChannelSplit | null {
  const search = sumOf(rows, SEARCH_METRICS);
  const maps = sumOf(rows, MAPS_METRICS);
  const total = search + maps;
  if (total <= 0) return null;
  const searchPercent = Math.round((search / total) * 100);
  return {
    total,
    search,
    maps,
    searchPercent,
    mapsPercent: 100 - searchPercent,
    mobilePercent: Math.round((sumOf(rows, MOBILE_METRICS) / total) * 100),
  };
}

// ── The message ───────────────────────────────────────────────────────────────────────────────────

export type StoryCta = { label: string; href: string; external: boolean };

export type StoryInput = {
  actions: ActionTotals;
  shown: { current: number; previous: number | null };
  /** Updates FoundNearBy sent to Google in the same 28 days (shown beside the numbers, never as their cause). */
  sentLast28Days: number;
  openFixes: number;
  potentialGain: number;
  /** The most useful open fix, or null (for example when nothing is open). */
  topFix: StoryCta | null;
};

export type PerformanceStory = {
  tone: "building" | "up" | "steady" | "down";
  headline: string;
  /** What the numbers say, in one or two sentences. */
  detail: string;
  /** Times shown against actions, or null when there is too little to say anything useful. */
  reach: string | null;
  /** Why to keep working, from the real open fixes. */
  keepGoing: string;
  cta: StoryCta;
};

/** Below this many times shown, "one action for every N times shown" is noise. */
export const REACH_MIN_SHOWN = 50;

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;
}

/**
 * What a customer-action total is made of, so a total is never read as one of its parts: "44 customer actions"
 * is 0 calls + 35 direction requests + 9 website clicks, not 44 calls.
 */
export function describeActionParts(actions: Pick<ActionTotals, "calls" | "directions" | "websiteClicks">): string {
  return `${plural(actions.calls, "call", "calls")}, ${plural(actions.directions, "direction request", "direction requests")} and ${plural(actions.websiteClicks, "website click", "website clicks")}`;
}

/**
 * The plain message above the numbers: what changed against the business's own previous 28 days, what
 * FoundNearBy did in the same time, and why to keep going. A drop is stated plainly, without a reason.
 * Pure.
 */
export function buildPerformanceStory(input: StoryInput): PerformanceStory {
  const { actions, shown, sentLast28Days, openFixes, potentialGain, topFix } = input;

  const keepGoing =
    openFixes > 0
      ? `${plural(openFixes, "fix is", "fixes are")} still open, worth up to ${potentialGain} points. Fixes you finish keep your Google profile complete and active.`
      : "Your fixes are done. Keep posts, photos and review replies going each week so your Google profile stays active.";
  const cta: StoryCta = openFixes > 0 && topFix ? topFix : { label: "See your score", href: "/tools/score", external: false };

  const sent = sentLast28Days > 0 ? ` FoundNearBy sent ${plural(sentLast28Days, "update", "updates")} to Google in the same 28 days.` : "";
  // A ratio only helps when it is a real "one in N" (N of 2 or more). When the two numbers are about the
  // same size (a small business), "one for every 1 times shown" is nonsense, so the two numbers stand alone.
  const timesShown = shown.current.toLocaleString("en-IN");
  const ratio = actions.current > 0 ? shown.current / actions.current : 0;
  const reach =
    shown.current >= REACH_MIN_SHOWN && actions.current > 0
      ? ratio >= 2
        ? `Your business was shown ${timesShown} times on Google, about one customer action for every ${Math.round(ratio).toLocaleString("en-IN")} times shown. Google counts one person on Search and on Maps twice, so treat this as a guide.`
        : `Your business was shown ${timesShown} times on Google, with ${plural(actions.current, "customer action", "customer actions")}. Google counts one person on Search and on Maps twice, so treat this as a guide.`
      : null;

  if (!actions.hasTrend || actions.previous === null) {
    const now =
      actions.current === 0
        ? "Google has not recorded any calls, direction requests or website clicks for your business in the last 28 days yet."
        : `Google has recorded ${plural(actions.current, "customer action", "customer actions")} in the last 28 days (${describeActionParts(actions)}).`;
    return {
      tone: "building",
      headline: "Your numbers are still building",
      detail: `${now} That is too few to call a trend, so FoundNearBy compares again as it grows.${sent}`,
      reach,
      keepGoing,
      cta,
    };
  }

  const diff = actions.current - actions.previous;
  const steadyBand = Math.max(1, Math.round(actions.previous * 0.1));
  const tone: PerformanceStory["tone"] = Math.abs(diff) <= steadyBand ? "steady" : diff > 0 ? "up" : "down";
  const headline =
    tone === "up"
      ? `Customer actions are up by ${diff.toLocaleString("en-IN")}`
      : tone === "down"
        ? `Customer actions are down by ${Math.abs(diff).toLocaleString("en-IN")}`
        : "Customer actions are steady";
  const counts = `${plural(actions.current, "customer action", "customer actions")} in the last 28 days (${describeActionParts(actions)}), ${actions.previous.toLocaleString("en-IN")} in the 28 days before.`;

  return { tone, headline, detail: `${counts}${sent}`, reach, keepGoing, cta };
}
