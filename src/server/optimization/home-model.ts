import { describeMetricChange } from "@/server/gbp-insights/change";
import {
  buildTasks,
  pointsToGain,
  scoreChange,
  type FixKind,
  type RuleSeverity,
  type ScoreChange,
  type StoredScan,
} from "@/server/optimization/rules";

/** Where an owner finishes verifying, or edits what only Google may change. */
export const GOOGLE_LISTINGS_URL = "https://business.google.com/locations";

/** The button on a task: where it leads and what it says. */
export const FIX_ACTIONS: Record<FixKind, { label: string; href: string; external: boolean }> = {
  verify_on_google: { label: "Verify on Google", href: GOOGLE_LISTINGS_URL, external: true },
  edit_on_google: { label: "Fix on Google", href: GOOGLE_LISTINGS_URL, external: true },
  // Phone, website and hours are changed in the app, then confirmed once and sent to Google (ADR 0042).
  edit_contact: { label: "Change it here", href: "/tools/business#contact-on-google", external: false },
  // Google owns the description (ADR 0031): FoundNearBy never writes it, so the owner edits it there.
  write_description: { label: "Edit on Google", href: GOOGLE_LISTINGS_URL, external: true },
  add_services: { label: "Add services", href: "/tools/business#business-services", external: false },
  attributes: { label: "Set attributes", href: "/tools/business#google-attributes", external: false },
  categories: { label: "Review categories", href: "/tools/business#google-categories", external: false },
  upload_photo: { label: "Add a photo", href: "/tools/photos", external: false },
  write_post: { label: "Write a post", href: "/tools/posts", external: false },
  reply_reviews: { label: "Reply to reviews", href: "/reviews", external: false },
  share_review_link: { label: "Get a review", href: "/tools/reviews", external: false },
  turn_on_automation: { label: "Open Automation", href: "/automation", external: false },
  see_reports: { label: "See your numbers", href: "/tools/reports", external: false },
};

/** Which card on the Automation page each "turn on automation" check is about (the page has an anchor for each). */
const AUTOMATION_ANCHOR: Record<string, string> = {
  auto_replies: "#review-rules",
  auto_posts: "#post-autopilot",
};

/** The checks whose fix is a phone, website or opening-hours change made in the app (ADR 0042). */
const CONTACT_RULE_IDS: readonly string[] = ["phone", "website", "hours", "hours_days"];

/**
 * Where "Fix on Google" opens: Google's search result for this business. An owner signed in to the
 * Google account that manages the listing sees the business panel there with its edit controls (the
 * Business Profile manager page redirects somewhere else and is not where owners expect to land).
 * The business name plus its city, unless the name already carries the city. Pure.
 */
export function googleSearchUrl(business: { name: string; city?: string | null }): string {
  const name = business.name.trim();
  const city = business.city?.trim();
  const query = city && !name.toLowerCase().includes(city.toLowerCase()) ? `${name} ${city}` : name;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/** The fixes that mean "change this on your Google listing" (verification keeps its own page). */
const EDIT_ON_GOOGLE_KINDS: readonly FixKind[] = ["edit_on_google", "write_description"];

/**
 * Point the "edit it on Google" tasks at the business's search result instead of the generic manager
 * page. Other tasks (in-app fixes, a waiting draft, verification) are untouched. Pure.
 */
export function withGoogleSearchLinks(model: HomeScoreModel, searchUrl: string | null | undefined): HomeScoreModel {
  if (!searchUrl) return model;
  return {
    ...model,
    tasks: model.tasks.map((task) =>
      task.external && task.href === GOOGLE_LISTINGS_URL && EDIT_ON_GOOGLE_KINDS.includes(task.fixKind)
        ? { ...task, href: searchUrl }
        : task
    ),
  };
}

/** One thing to do, ready to show. */
export type HomeTask = {
  id: string;
  title: string;
  /** What we saw, one sentence. */
  detail: string;
  /** What to do, one sentence. */
  fix: string;
  /** What kind of fix it is (the findings report groups by who does it). */
  fixKind: FixKind;
  severity: RuleSeverity;
  /** Score points fixing it adds. */
  gain: number;
  label: string;
  href: string;
  external: boolean;
  overdue: boolean;
};

/**
 * How the Home score card reads:
 * - `pending`: no scan yet (the first check is still on its way).
 * - `unverified`: Google does not show the listing as verified, so there is no score yet.
 * - `limited`: too little could be read to show an honest number.
 * - `scored`: a score, its weekly change and the tasks that would raise it.
 */
export type HomeScoreModel = {
  state: "pending" | "unverified" | "limited" | "scored";
  score: number | null;
  change: ScoreChange | null;
  tasks: readonly HomeTask[];
  /** Points all the tasks together would add (a ceiling: fixes may overlap). */
  potentialGain: number;
};

/** Turn a stored scan into what Home shows. Pure. */
export function buildHomeScoreModel(scan: StoredScan | null, now: Date): HomeScoreModel {
  if (!scan) return { state: "pending", score: null, change: null, tasks: [], potentialGain: 0 };

  // Points add up to exactly 100 minus the score, and there are none without a score.
  const gains = pointsToGain(scan.results, scan.score);
  const tasks: HomeTask[] = buildTasks(scan.results, scan.firstFailedAt, now).map((task) => {
    // A scan stored before ADR 0042 still says "fix it on Google" for these: the app edits them now.
    const fixKind = CONTACT_RULE_IDS.includes(task.id) ? "edit_contact" : task.fixKind;
    const action = FIX_ACTIONS[fixKind];
    // "Turn on automation" opens the Automation page at the card for THIS check, not at the top.
    const href = fixKind === "turn_on_automation" && AUTOMATION_ANCHOR[task.id] ? `${action.href}${AUTOMATION_ANCHOR[task.id]}` : action.href;
    return {
      id: task.id,
      title: task.title,
      detail: task.detail,
      fix: task.fix,
      fixKind,
      severity: task.severity,
      gain: gains[task.id] ?? 0,
      label: action.label,
      href,
      external: action.external,
      overdue: task.overdue,
    };
  });
  const potentialGain = tasks.reduce((sum, task) => sum + task.gain, 0);

  const unverified = scan.results.some((r) => r.id === "verified" && r.status === "fail");
  if (scan.score === null) {
    return {
      state: unverified ? "unverified" : "limited",
      score: null,
      change: null,
      tasks,
      potentialGain,
    };
  }
  return { state: "scored", score: scan.score, change: scoreChange(scan.history, now), tasks, potentialGain };
}

/** A check that is not a to-do: either passing or not checked yet. */
export type ScoreRow = {
  id: string;
  title: string;
  detail: string;
  severity: RuleSeverity;
};

/** Everything behind the score, for the full score page. */
export type ScoreBreakdown = {
  model: HomeScoreModel;
  /** Checks that pass, most serious first. */
  passed: readonly ScoreRow[];
  /** Checks that could not be read yet (left out of the score). */
  notChecked: readonly ScoreRow[];
  checked: number;
  total: number;
  /** When the scan ran; null before the first scan. */
  scannedAt: string | null;
};

const SEVERITY_ORDER: Record<RuleSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * The whole checklist behind the score: every fix (not just the top few), what passes, and what
 * could not be checked yet. Pure.
 */
export function buildScoreBreakdown(scan: StoredScan | null, now: Date): ScoreBreakdown {
  const model = buildHomeScoreModel(scan, now);
  const rows = (status: "pass" | "not_checked"): ScoreRow[] =>
    (scan?.results ?? [])
      .filter((r) => r.status === status)
      .map((r) => ({ id: r.id, title: r.title, detail: r.detail, severity: r.severity }))
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return {
    model,
    passed: rows("pass"),
    notChecked: rows("not_checked"),
    checked: scan?.checked ?? 0,
    total: scan?.total ?? 0,
    scannedAt: scan?.scannedAt ?? null,
  };
}

/** One small score under the hero, with where it leads. */
export type ScoreTile = {
  key: "week" | "customers" | "automation" | "reviews";
  label: string;
  value: string;
  /** One short line that says exactly what the number counts. */
  hint: string;
  href: string;
};

export type ScoreTileInputs = {
  /** Things sent to Google in the last 7 days (replies, posts, photos, profile updates). */
  sentThisWeek: number;
  /** The scan's customer actions (calls + directions + website clicks); null when unreadable. */
  customerActions: { current: number; previous: number } | null;
  /** True when the listing is unverified (so the hint can say why there is no number). */
  unverified: boolean;
  automation: { autoReplyHighStars: boolean; autoPosts: boolean };
  reviews: { total: number; averageRating: number | null; replied: number };
};

/**
 * The four numbers under the hero. Every one counts something real the owner can move, and every
 * hint says what it counts (the owner may judge them, so nothing is a vague "score"). Pure.
 */
export function buildScoreTiles(input: ScoreTileInputs): ScoreTile[] {
  const { sentThisWeek, customerActions, automation, reviews } = input;

  const customers: ScoreTile = customerActions
    ? {
        key: "customers",
        label: "Customer actions",
        value: customerActions.current.toLocaleString("en-IN"),
        hint: describeMetricChange(customerActions.current, customerActions.previous)?.text ?? "Last 28 days",
        href: "/tools/reports",
      }
    : {
        key: "customers",
        label: "Customer actions",
        value: "—",
        hint: input.unverified ? "Shows once you are verified" : "Not available yet",
        href: "/tools/reports",
      };

  const on = [automation.autoReplyHighStars, automation.autoPosts].filter(Boolean).length;
  const automationHint =
    on === 2
      ? "Replies and posts on"
      : on === 0
        ? "Replies and posts off"
        : automation.autoReplyHighStars
          ? "Replies on, posts off"
          : "Posts on, replies off";

  const repliedPct = reviews.total > 0 ? Math.round((reviews.replied / reviews.total) * 100) : null;

  return [
    {
      key: "week",
      label: "This week",
      value: String(sentThisWeek),
      hint: sentThisWeek === 0 ? "Nothing sent to Google yet" : "sent to Google",
      href: "/tools/actions",
    },
    customers,
    { key: "automation", label: "Automation", value: `${Math.round((on / 2) * 100)}%`, hint: automationHint, href: "/automation" },
    {
      key: "reviews",
      label: "Reviews",
      value: reviews.averageRating === null ? "—" : reviews.averageRating.toFixed(1),
      hint: repliedPct === null ? "No reviews yet" : `${reviews.total} ${reviews.total === 1 ? "review" : "reviews"}, ${repliedPct}% replied`,
      href: "/reviews",
    },
  ];
}

/**
 * When FoundNearBy has already prepared a description rewrite, the description tasks open it (in
 * the review queue) instead of sending the owner to Google: the fix is waiting for their OK. Other
 * tasks are untouched. Pure.
 */
export function withDraftLinks(model: HomeScoreModel, descriptionActionId: string | null): HomeScoreModel {
  if (!descriptionActionId) return model;
  return {
    ...model,
    tasks: model.tasks.map((task) =>
      task.id.startsWith("description_")
        ? { ...task, label: "Review new description", href: `/actions/${descriptionActionId}?queue=1`, external: false }
        : task
    ),
  };
}

/** "+3 this week" / "-2 in 4 days" / "No change this week"; null when there is no earlier score yet. */
export function describeChange(change: ScoreChange | null): string | null {
  if (!change) return null;
  const span = change.sinceDays >= 6 ? "this week" : `in ${change.sinceDays} ${change.sinceDays === 1 ? "day" : "days"}`;
  if (change.delta === 0) return `No change ${span}`;
  return `${change.delta > 0 ? "+" : "−"}${Math.abs(change.delta)} ${span}`;
}
