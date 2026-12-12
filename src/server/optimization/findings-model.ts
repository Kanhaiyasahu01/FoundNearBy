import type { HomeTask } from "@/server/optimization/home-model";
import type { StoredScan } from "@/server/optimization/rules";

/**
 * The first-findings report (competitor-style: scan, what is wrong, who fixes it, what happens
 * every week). Pure: no database, no Google. Every line comes from the stored scan or from facts
 * the worker already read; nothing here is estimated (no revenue guess, no "this fix caused that").
 */

/** Who does what for one finding. */
export type FindingGroupKey = "ready" | "prepare" | "turn_on" | "quick" | "google";

export type FindingGroup = {
  key: FindingGroupKey;
  title: string;
  hint: string;
  tasks: readonly HomeTask[];
  /** Points the group's fixes add together (a ceiling: fixes may overlap). */
  gain: number;
};

/** What is really running for this business, so the report never promises work that will not happen. */
export type FindingContext = {
  /** Profile improvements are on and the AI is configured: descriptions and attributes get prepared. */
  improvementsRun: boolean;
  /** Auto posts are on, the connection can post and the AI is configured: posts get prepared. */
  postsRun: boolean;
  /** The one-tap "Turn on" can start the weekly work (the AI is configured). */
  canTurnOn: boolean;
  /** The "Turn on" card is still open on this page (else the owner uses the Automation page). */
  firstRunOpen: boolean;
  /** Review replies already drafted and waiting for the owner. */
  repliesWaiting: number;
};

/**
 * Which group one task belongs to. Decided from the final task (after a prepared description is
 * linked) and from what is running, never from the kind of fix alone:
 * - a task that already opens a draft is "ready for your OK";
 * - replies are drafted by the review sync, so they are prepared (or ready once drafted);
 * - descriptions, attributes and posts are prepared only when that automation really runs; if it
 *   could be turned on it says so, and otherwise the owner does it (in the app, or on Google).
 */
export function classifyFinding(task: HomeTask, context: FindingContext): FindingGroupKey {
  if (task.href.startsWith("/actions/")) return "ready";
  if (task.fixKind === "reply_reviews") return context.repliesWaiting > 0 ? "ready" : "prepare";

  const improvement = task.fixKind === "write_description" || task.fixKind === "attributes";
  const post = task.fixKind === "write_post";
  if (improvement || post) {
    if (improvement ? context.improvementsRun : context.postsRun) return "prepare";
    if (context.canTurnOn) return "turn_on";
  }
  return task.external ? "google" : "quick";
}

const GROUP_ORDER: readonly FindingGroupKey[] = ["ready", "prepare", "turn_on", "quick", "google"];

/** Group the failing checks, in the order an owner should read them. Empty groups are left out. */
export function groupFindings(tasks: readonly HomeTask[], context: FindingContext): FindingGroup[] {
  const copy: Record<FindingGroupKey, { title: string; hint: string }> = {
    ready: { title: "Ready for your OK", hint: "FoundNearBy already drafted these. Open one, read it, then approve." },
    prepare: { title: "FoundNearBy prepares these", hint: "You approve each one first. Nothing reaches Google without you." },
    turn_on: {
      title: "Turn on weekly work and FoundNearBy prepares these",
      hint: context.firstRunOpen ? "Tap Enable all below. You still approve posts and profile changes." : "Switch it on from the Automation page. You still approve each one.",
    },
    quick: { title: "Quick fixes you can do now", hint: "About a minute each, right here in FoundNearBy." },
    google: {
      title: "Fix on Google",
      hint: "Google owns these details, so you change them there. FoundNearBy reads the change back on the next check.",
    },
  };

  const buckets = new Map<FindingGroupKey, HomeTask[]>();
  for (const task of tasks) {
    const key = classifyFinding(task, context);
    buckets.set(key, [...(buckets.get(key) ?? []), task]);
  }
  return GROUP_ORDER.flatMap((key) => {
    const list = buckets.get(key);
    if (!list || list.length === 0) return [];
    return [{ key, ...copy[key], tasks: list, gain: list.reduce((sum, task) => sum + task.gain, 0) }];
  });
}

/** The facts the scan stored or the review sync holds, as short plain sentences. No guesses. */
export function buildFacts(input: {
  customerActions: { current: number; previous: number } | null;
  reviews: { total: number; averageRating: number | null; replied: number; unansweredOverSevenDays: number } | null;
}): string[] {
  const facts: string[] = [];
  const actions = input.customerActions;
  if (actions && actions.current + actions.previous > 0) {
    // The total is a sum of three things; never word it so it reads as "calls" alone (44 actions can hold 0 calls).
    facts.push(
      `${actions.current} customer actions in the last 28 days (${actions.previous} in the 28 days before). A customer action is a call, a direction request or a website click.`
    );
  }
  const reviews = input.reviews;
  if (reviews && reviews.total > 0) {
    const rating = reviews.averageRating !== null ? `${reviews.averageRating.toFixed(1)} stars from ` : "";
    facts.push(`${rating}${reviews.total} ${reviews.total === 1 ? "review" : "reviews"}, ${reviews.replied} replied to.`);
    if (reviews.unansweredOverSevenDays > 0) {
      facts.push(
        `${reviews.unansweredOverSevenDays} ${reviews.unansweredOverSevenDays === 1 ? "review has" : "reviews have"} waited over a week for a reply.`
      );
    }
  }
  return facts;
}

/** The "before and after" of the first check. */
export type SinceProgress = {
  /** When the first scored check was taken (ISO): always shown, so the owner knows what "since" means. */
  since: string;
  fromScore: number;
  /** Today's score, or null when none is shown now. */
  toScore: number | null;
  /** Change in score; null when the rules changed since (a rule change is never shown as a gain or a loss). */
  delta: number | null;
  /** Checks that failed at the first check and pass now (counted by id, so it survives a rules change). */
  fixed: number;
  fixedTitles: readonly string[];
  /** Something worth showing: at least one fix, or a real score change. */
  hasProgress: boolean;
};

/** How far the listing has come since its first scored check. Null before there is a baseline. Pure. */
export function progressSince(scan: StoredScan | null): SinceProgress | null {
  const baseline = scan?.baseline;
  if (!scan || !baseline) return null;

  const sameRules = baseline.rulesVersion === scan.rulesVersion;
  const delta = scan.score !== null && sameRules ? scan.score - baseline.score : null;
  const now = new Map(scan.results.map((result) => [result.id, result]));
  const fixedResults = baseline.failing.flatMap((id) => {
    const result = now.get(id);
    return result && result.status === "pass" ? [result] : [];
  });

  return {
    since: baseline.at,
    fromScore: baseline.score,
    toScore: scan.score,
    delta,
    fixed: fixedResults.length,
    fixedTitles: fixedResults.slice(0, 5).map((result) => result.title),
    // A drop is not progress: the card only shows fixes or a real gain, never a green "trending up" on a loss.
    hasProgress: fixedResults.length > 0 || (delta ?? 0) > 0,
  };
}
