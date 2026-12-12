import { z } from "zod";

/**
 * The optimisation score (Day 2): our OWN checklist over a listing, not Google's rules and not
 * A leading competitor's score (a leading competitor publishes neither its factors nor its weights). Structure and several
 * thresholds are adapted from the MIT-licensed checklist in tanzeeldevAi/google-business-profile-
 * ai-automation, whose authors state their weights are rules of thumb. Treat every number here as
 * "our recommendation". A rule whose data is unavailable is NOT CHECKED: it is left out of the
 * score instead of counting as a pass or a fail. Pure: no database, no Google.
 */

/** Severities, most serious first. */
export const RULE_SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type RuleSeverity = (typeof RULE_SEVERITIES)[number];

/** Points a passing rule earns, by severity (our weights, not evidence-based). */
export const SEVERITY_POINTS: Record<RuleSeverity, number> = {
  critical: 20,
  high: 10,
  medium: 5,
  low: 2,
};

/** Days an owner is given to fix a failing rule, counted from when it first failed. */
export const SEVERITY_DUE_DAYS: Record<RuleSeverity, number> = {
  critical: 1,
  high: 3,
  medium: 7,
  low: 14,
};

/**
 * What the owner does about a failing rule. Name, address and verification are never written by
 * FoundNearBy (a leading competitor never edits them either), so those tasks point at Google. Phone, website and
 * opening hours are changed in the app (`edit_contact`, ADR 0042): the owner enters them, confirms
 * once, and we send them to Google.
 */
export const FIX_KINDS = [
  "edit_on_google",
  "edit_contact",
  "verify_on_google",
  "write_description",
  "add_services",
  "attributes",
  "categories",
  "upload_photo",
  "write_post",
  "reply_reviews",
  "share_review_link",
  "turn_on_automation",
  "see_reports",
] as const;
export type FixKind = (typeof FIX_KINDS)[number];

/**
 * Bump this whenever a rule or a weight changes. A stored score only compares with scores of the
 * SAME version, so changing the rules never shows up as a fake "+7 this week".
 */
export const RULES_VERSION = 2;

/** The areas a rule belongs to, in the order the checklist is read. */
export const RULE_AREAS = [
  "profile",
  "contact",
  "categories",
  "content",
  "hours",
  "photos",
  "reviews",
  "posts",
  "automation",
  "visibility",
] as const;
export type RuleArea = (typeof RULE_AREAS)[number];

/** What a scan found out about one listing. `null` means "could not be read": the rule is not checked. */
export type ScanInputs = {
  now: Date;
  verification: "verified" | "unverified" | "unknown";
  businessType: "STOREFRONT" | "SERVICE_AREA" | "HYBRID";
  phone: string | null;
  website: string | null;
  hasAddress: boolean;
  description: string | null;
  /** Words of the owner's category label and the city, for the "names what you are and where" check. */
  categoryWords: readonly string[];
  locality: string | null;
  hasPrimaryCategory: boolean;
  additionalCategories: number;
  serviceCount: number;
  attributeCount: number | null;
  /** Days of the week the listing is open; null when Google shows no hours. */
  openDays: number | null;
  photos: {
    /** Google's own total (the read is bounded). */
    total: number | null;
    /** The newest photo the OWNER added: customer photos and the profile photo (1970 time) excluded. */
    newestOwnerAt: Date | null;
  } | null;
  posts: { liveLast90: number; newestAt: Date | null } | null;
  reviews: {
    total: number;
    averageRating: number | null;
    replied: number;
    unansweredOverSevenDays: number;
    inLast90Days: number;
  } | null;
  /** What the agent does on its own for this business; null when it could not be read. */
  automation: {
    /** At least one 4 to 5 star rule sends its reply without a tap (ADR 0027 allows only that). */
    autoReplyHighStars: boolean;
    /** The auto-post schedule is on (its drafts still wait for the owner). */
    autoPosts: boolean;
  } | null;
  /**
   * Customer actions on Google (calls + direction requests + website clicks): the last 28 days
   * and the 28 days before. Null when unreadable (unverified, or Google unavailable).
   */
  customerActions: { current: number; previous: number } | null;
  /**
   * Changes Google made to the listing that the owner has not reviewed: the fields that differ and
   * the services Google added. Null when the listing could not be read (the last known stays).
   */
  googleSuggestions?: { fields: readonly string[]; services: readonly string[] } | null;
  /**
   * The services Google offers for the listing's categories (`offered`) and the ones the listing shows
   * (`listed`), as Google names them. Null when the listing could not be read (the last known stays).
   */
  serviceMenu?: { offered: readonly string[]; listed: readonly string[] } | null;
};

/**
 * The most customer actions in the earlier 28 days that are still "too few to compare". Below it neither the
 * score's `customer_actions` check nor the numbers card on Home calls a change a trend, so the two can never
 * disagree (a drop from 4 to 2 is noise, not news).
 */
export const CUSTOMER_ACTIONS_MIN_PREVIOUS = 10;

export type RuleStatus = "pass" | "fail" | "not_checked";

export type RuleResult = {
  id: string;
  area: RuleArea;
  title: string;
  severity: RuleSeverity;
  status: RuleStatus;
  /** One plain sentence: what we saw. */
  detail: string;
  /** One plain sentence: what to do. */
  fix: string;
  fixKind: FixKind;
};

type Verdict = { pass: boolean; detail: string } | null;

type Rule = {
  id: string;
  area: RuleArea;
  title: string;
  severity: RuleSeverity;
  fix: string;
  fixKind: FixKind;
  /** Null = the data is unavailable, so the rule is not checked. */
  check: (input: ScanInputs) => Verdict;
};

const DAY_MS = 86_400_000;
const daysAgo = (now: Date, then: Date) => (now.getTime() - then.getTime()) / DAY_MS;

/** Google's policy bars links, phone numbers and promotional wording in a description. */
const URL_PATTERN = /https?:\/\/|www\./i;
const PHONE_PATTERN = /\+?\d[\d\s().-]{7,}\d/;
const PROMO_PATTERN = /\b(\d{1,3}\s?%\s?off|discount|limited time|call now|cheapest|best price|on sale|sale)\b/i;

/**
 * What breaks Google's description policy in a text (a link, a phone number, promotional
 * wording); empty when it is clean. Used by the score check and to refuse a drafted rewrite. Pure.
 */
export function descriptionProblems(text: string): string[] {
  return [
    URL_PATTERN.test(text) ? "a link" : null,
    PHONE_PATTERN.test(text) ? "a phone number" : null,
    PROMO_PATTERN.test(text) ? "promotional wording" : null,
  ].filter((problem): problem is string => problem !== null);
}

/** Google's own cap on a description. */
export const DESCRIPTION_MAX = 750;
/** Our recommended minimum description length (a rule of thumb, not a Google requirement). */
export const DESCRIPTION_RECOMMENDED_MIN = 500;

const RULES: readonly Rule[] = [
  {
    id: "verified",
    area: "profile",
    title: "Your Google profile is verified",
    severity: "critical",
    fix: "Verify your Google profile. Nothing else works fully until it is verified.",
    fixKind: "verify_on_google",
    check: (i) =>
      i.verification === "unknown"
        ? null
        : { pass: i.verification === "verified", detail: i.verification === "verified" ? "Google shows your profile as verified." : "Google does not show your profile as verified yet." },
  },
  {
    id: "phone",
    area: "contact",
    title: "A phone number is on your Google profile",
    severity: "critical",
    fix: "Add your phone number here. We send it to Google after you confirm.",
    fixKind: "edit_contact",
    check: (i) => ({ pass: Boolean(i.phone), detail: i.phone ? "A phone number is on your Google profile." : "Your Google profile has no phone number." }),
  },
  {
    id: "address",
    area: "contact",
    title: "Your address is complete",
    severity: "critical",
    fix: "Add your full address on Google, or set a service area if you travel to customers.",
    fixKind: "edit_on_google",
    check: (i) =>
      i.businessType === "SERVICE_AREA"
        ? { pass: true, detail: "You serve customers at their location, so no street address is needed." }
        : { pass: i.hasAddress, detail: i.hasAddress ? "Your address is on your Google profile." : "Your Google profile has no address." },
  },
  {
    id: "website",
    area: "contact",
    title: "A website is linked",
    severity: "high",
    fix: "Add your website here. We send it to Google after you confirm.",
    fixKind: "edit_contact",
    check: (i) => ({ pass: Boolean(i.website), detail: i.website ? "A website is linked." : "Your Google profile has no website." }),
  },
  {
    id: "primary_category",
    area: "categories",
    title: "A main category is set",
    severity: "critical",
    fix: "Choose the main category that best describes your business on Google.",
    fixKind: "edit_on_google",
    check: (i) => ({ pass: i.hasPrimaryCategory, detail: i.hasPrimaryCategory ? "A main category is set." : "Your Google profile has no main category." }),
  },
  {
    id: "extra_categories",
    area: "categories",
    title: "Extra categories describe what else you do",
    severity: "low",
    fix: "If other categories truly describe your business, add them. Never add categories that do not fit: Google can suspend profiles for that.",
    fixKind: "categories",
    check: (i) => ({
      pass: i.additionalCategories >= 3,
      detail: `You have ${i.additionalCategories} extra ${i.additionalCategories === 1 ? "category" : "categories"}.`,
    }),
  },
  {
    id: "description_exists",
    area: "content",
    title: "Your Google profile has a description",
    severity: "high",
    fix: "Write a description. We can draft one from what Google shows, and you approve it first.",
    fixKind: "write_description",
    check: (i) => ({ pass: Boolean(i.description?.trim()), detail: i.description?.trim() ? "Your Google profile has a description." : "Your Google profile has no description." }),
  },
  {
    id: "description_length",
    area: "content",
    title: "Your description is thorough",
    severity: "medium",
    fix: `Aim for ${DESCRIPTION_RECOMMENDED_MIN} to ${DESCRIPTION_MAX} characters about what you offer and where. Google allows at most ${DESCRIPTION_MAX}.`,
    fixKind: "write_description",
    check: (i) => {
      const length = i.description?.trim().length ?? 0;
      if (length === 0) return null; // already covered by "has a description"
      return { pass: length >= DESCRIPTION_RECOMMENDED_MIN, detail: `Your description is ${length} characters.` };
    },
  },
  {
    id: "description_clean",
    area: "content",
    title: "Your description follows Google's content rules",
    severity: "high",
    fix: "Remove links, phone numbers and promotional wording from your description: Google's policy does not allow them.",
    fixKind: "write_description",
    check: (i) => {
      const text = i.description?.trim();
      if (!text) return null;
      const problems = descriptionProblems(text);
      return {
        pass: problems.length === 0,
        detail: problems.length === 0 ? "No links, phone numbers or promotional wording." : `Your description contains ${problems.join(" and ")}.`,
      };
    },
  },
  {
    id: "description_local",
    area: "content",
    title: "Your description says what you are and where",
    severity: "medium",
    fix: "Mention what kind of business you are and the area you serve, in your own words.",
    fixKind: "write_description",
    check: (i) => {
      const text = i.description?.trim().toLowerCase();
      if (!text) return null;
      const hasWhat = i.categoryWords.some((word) => word.length > 2 && text.includes(word.toLowerCase()));
      const hasWhere = Boolean(i.locality) && text.includes((i.locality ?? "").toLowerCase());
      return {
        pass: hasWhat && hasWhere,
        detail: hasWhat && hasWhere ? "It names your kind of business and your area." : `It does not clearly name your ${hasWhat ? "" : "kind of business"}${!hasWhat && !hasWhere ? " or " : ""}${hasWhere ? "" : "area"}.`,
      };
    },
  },
  {
    id: "services",
    area: "content",
    title: "You list your services",
    severity: "high",
    fix: "Add at least five of the services customers look for. We suggest them to Google for your approval.",
    fixKind: "add_services",
    check: (i) => ({ pass: i.serviceCount >= 5, detail: `You list ${i.serviceCount} ${i.serviceCount === 1 ? "service" : "services"}.` }),
  },
  {
    id: "attributes",
    area: "content",
    title: "Attributes are filled in",
    severity: "medium",
    fix: "Set the attributes that apply (payments, accessibility, amenities). We can suggest them from your own text.",
    fixKind: "attributes",
    check: (i) =>
      i.attributeCount === null
        ? null
        : { pass: i.attributeCount >= 5, detail: `${i.attributeCount} ${i.attributeCount === 1 ? "attribute is" : "attributes are"} set.` },
  },
  {
    id: "hours",
    area: "hours",
    title: "Opening hours are set",
    severity: "critical",
    fix: "Set your opening hours here. We send them to Google after you confirm.",
    fixKind: "edit_contact",
    check: (i) => ({ pass: i.openDays !== null, detail: i.openDays !== null ? "Opening hours are set." : "Your Google profile shows no opening hours." }),
  },
  {
    id: "hours_days",
    area: "hours",
    title: "You are open most of the week",
    severity: "high",
    fix: "If you are open more days, add them here. Ignore this if your hours are right.",
    fixKind: "edit_contact",
    check: (i) => (i.openDays === null ? null : { pass: i.openDays >= 5, detail: `You are open ${i.openDays} ${i.openDays === 1 ? "day" : "days"} a week.` }),
  },
  {
    id: "photo_count",
    area: "photos",
    title: "You have plenty of photos",
    severity: "high",
    fix: "Add photos of your storefront, inside, products and team. Aim for at least 20.",
    fixKind: "upload_photo",
    check: (i) =>
      i.photos === null || i.photos.total === null
        ? null
        : { pass: i.photos.total >= 20, detail: `Your Google profile has ${i.photos.total} ${i.photos.total === 1 ? "photo" : "photos"}.` },
  },
  {
    id: "photo_fresh",
    area: "photos",
    title: "You added a photo recently",
    severity: "high",
    fix: "Add a fresh photo: Google profiles with recent photos look active.",
    fixKind: "upload_photo",
    check: (i) => {
      if (i.photos === null) return null;
      if (i.photos.newestOwnerAt === null) return { pass: false, detail: "We could not find a photo you added." };
      const days = Math.floor(daysAgo(i.now, i.photos.newestOwnerAt));
      return { pass: days <= 30, detail: `Your newest photo is ${days} ${days === 1 ? "day" : "days"} old.` };
    },
  },
  {
    id: "review_rating",
    area: "reviews",
    title: "Your average rating is healthy",
    severity: "high",
    fix: "Ask happy customers for a review with your review link.",
    fixKind: "share_review_link",
    check: (i) =>
      i.reviews === null || i.reviews.averageRating === null
        ? null
        : { pass: i.reviews.averageRating >= 4, detail: `Your average rating is ${i.reviews.averageRating.toFixed(1)}.` },
  },
  {
    id: "review_replies",
    area: "reviews",
    title: "You reply to your reviews",
    severity: "critical",
    fix: "Reply to the reviews that are waiting. We draft each reply and you approve it.",
    fixKind: "reply_reviews",
    check: (i) => {
      if (i.reviews === null || i.reviews.total === 0) return null;
      const rate = Math.round((i.reviews.replied / i.reviews.total) * 100);
      return { pass: rate >= 95, detail: `You have replied to ${rate}% of your reviews.` };
    },
  },
  {
    id: "review_stale",
    area: "reviews",
    title: "No review waits more than a week",
    severity: "high",
    fix: "Reply to the oldest waiting reviews first.",
    fixKind: "reply_reviews",
    check: (i) =>
      i.reviews === null || i.reviews.total === 0
        ? null
        : {
            pass: i.reviews.unansweredOverSevenDays === 0,
            detail:
              i.reviews.unansweredOverSevenDays === 0
                ? "Every review has a reply or is under a week old."
                : `${i.reviews.unansweredOverSevenDays} ${i.reviews.unansweredOverSevenDays === 1 ? "review has" : "reviews have"} waited more than a week.`,
          },
  },
  {
    id: "review_recent",
    area: "reviews",
    title: "You get new reviews",
    severity: "high",
    fix: "Share your review link with recent customers.",
    fixKind: "share_review_link",
    check: (i) => (i.reviews === null ? null : { pass: i.reviews.inLast90Days >= 3, detail: `${i.reviews.inLast90Days} new ${i.reviews.inLast90Days === 1 ? "review" : "reviews"} in the last 90 days.` }),
  },
  {
    id: "post_fresh",
    area: "posts",
    title: "You posted this week",
    severity: "high",
    fix: "Write a post. We draft it and you approve it.",
    fixKind: "write_post",
    check: (i) => {
      if (i.posts === null) return null;
      if (i.posts.newestAt === null) return { pass: false, detail: "You have no recent posts." };
      const days = Math.floor(daysAgo(i.now, i.posts.newestAt));
      return { pass: days <= 7, detail: `Your newest post is ${days} ${days === 1 ? "day" : "days"} old.` };
    },
  },
  {
    id: "post_volume",
    area: "posts",
    title: "You post regularly",
    severity: "medium",
    fix: "Schedule a few posts ahead so your Google profile stays active.",
    fixKind: "write_post",
    check: (i) => (i.posts === null ? null : { pass: i.posts.liveLast90 >= 8, detail: `${i.posts.liveLast90} ${i.posts.liveLast90 === 1 ? "post" : "posts"} in the last 90 days.` }),
  },
  {
    id: "auto_replies",
    area: "automation",
    title: "Your agent answers good reviews for you",
    severity: "medium",
    fix: "Turn on automatic replies for 4 and 5 star reviews. Lower ratings always wait for you.",
    fixKind: "turn_on_automation",
    check: (i) =>
      i.automation === null
        ? null
        : {
            pass: i.automation.autoReplyHighStars,
            detail: i.automation.autoReplyHighStars ? "4 and 5 star reviews get a reply without a tap." : "Every review reply waits for your tap.",
          },
  },
  {
    id: "auto_posts",
    area: "automation",
    title: "Your agent keeps posts coming",
    severity: "medium",
    fix: "Turn on auto posts. Your agent drafts them and you approve each one.",
    fixKind: "turn_on_automation",
    check: (i) =>
      i.automation === null
        ? null
        : { pass: i.automation.autoPosts, detail: i.automation.autoPosts ? "Auto posts are on." : "Auto posts are off." },
  },
  {
    id: "customer_actions",
    area: "visibility",
    title: "Customers are still reaching out",
    severity: "low",
    fix: "If calls, directions and website clicks are falling, refresh your photos and post this week. This one follows Google's numbers, so it moves slowly.",
    fixKind: "see_reports",
    check: (i) => {
      const actions = i.customerActions;
      // Too few to compare: a drop from 4 to 2 is noise, not news.
      if (actions === null || actions.previous < CUSTOMER_ACTIONS_MIN_PREVIOUS) return null;
      const pass = actions.current >= actions.previous * 0.7;
      return {
        pass,
        detail: pass
          ? `${actions.current} customer actions in the last 28 days (${actions.previous} before).`
          : `${actions.current} customer actions in the last 28 days, down from ${actions.previous}.`,
      };
    },
  },
];

/** How much of the checklist could be checked: below "partial" the number is not shown as a score. */
export type ScanConfidence = "full" | "partial" | "low";

export type ScanResult = {
  /** 0 to 100 over the rules that could be checked; null when too few could be. */
  score: number | null;
  confidence: ScanConfidence;
  checked: number;
  total: number;
  results: RuleResult[];
};

/**
 * Run every rule. The score is the points earned over the points of the rules that could be
 * checked. Fewer than half checked means "not enough data yet" (a null score), never a
 * high-looking number built from a handful of rules.
 */
export function scoreListing(input: ScanInputs): ScanResult {
  const results: RuleResult[] = RULES.map((rule) => {
    const verdict = rule.check(input);
    return {
      id: rule.id,
      area: rule.area,
      title: rule.title,
      severity: rule.severity,
      status: verdict === null ? "not_checked" : verdict.pass ? "pass" : "fail",
      detail: verdict?.detail ?? "We could not check this yet.",
      fix: rule.fix,
      fixKind: rule.fixKind,
    };
  });

  const checkedResults = results.filter((r) => r.status !== "not_checked");
  const possible = checkedResults.reduce((sum, r) => sum + SEVERITY_POINTS[r.severity], 0);
  const earned = checkedResults
    .filter((r) => r.status === "pass")
    .reduce((sum, r) => sum + SEVERITY_POINTS[r.severity], 0);

  const coverage = checkedResults.length / results.length;
  const confidence: ScanConfidence = coverage >= 0.8 ? "full" : coverage >= 0.5 ? "partial" : "low";
  return {
    score: confidence === "low" || possible === 0 ? null : Math.round((earned / possible) * 100),
    confidence,
    checked: checkedResults.length,
    total: results.length,
    results,
  };
}

/** A failing rule as an owner task. */
export type OptimizationTask = RuleResult & { firstFailedAt: string; dueAt: string; overdue: boolean };

/**
 * Remember when each rule FIRST failed (carried across scans), so a rescan never pushes a
 * due date into the future. A rule that passes (or is not checked) is forgotten.
 */
export function carryFirstFailed(
  previous: Readonly<Record<string, string>>,
  results: readonly RuleResult[],
  now: Date
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const result of results) {
    if (result.status === "fail") next[result.id] = previous[result.id] ?? now.toISOString();
  }
  return next;
}

/** Failing rules as tasks, most severe first, each with a due date from when it first failed. */
export function buildTasks(
  results: readonly RuleResult[],
  firstFailedAt: Readonly<Record<string, string>>,
  now: Date
): OptimizationTask[] {
  const order = new Map(RULE_SEVERITIES.map((severity, index) => [severity, index]));
  return results
    .filter((r) => r.status === "fail")
    .map((r) => {
      const first = firstFailedAt[r.id] ?? now.toISOString();
      const due = new Date(new Date(first).getTime() + SEVERITY_DUE_DAYS[r.severity] * DAY_MS);
      return { ...r, firstFailedAt: first, dueAt: due.toISOString(), overdue: due.getTime() < now.getTime() };
    })
    .sort((a, b) => (order.get(a.severity) ?? 9) - (order.get(b.severity) ?? 9) || a.dueAt.localeCompare(b.dueAt));
}

const ruleResultSchema = z.object({
  id: z.string(),
  area: z.enum(RULE_AREAS),
  title: z.string(),
  severity: z.enum(RULE_SEVERITIES),
  status: z.enum(["pass", "fail", "not_checked"]),
  detail: z.string(),
  fix: z.string(),
  fixKind: z.enum(FIX_KINDS),
});

/** Most daily scores kept for the weekly change (about two months). */
export const HISTORY_LIMIT = 60;

/** The stored scan (`Business.optimizationScan`). */
export const storedScanSchema = z.object({
  version: z.literal(1),
  scannedAt: z.string(),
  score: z.number().int().min(0).max(100).nullable(),
  confidence: z.enum(["full", "partial", "low"]),
  checked: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  results: z.array(ruleResultSchema),
  firstFailedAt: z.record(z.string(), z.string()),
  /** The rules this score was made with (`RULES_VERSION`); a scan from before versioning reads as 1. */
  rulesVersion: z.number().int().default(1),
  /**
   * One entry per day, oldest first: the score that day (null when it was not shown) and the
   * rules version it was made with. Only entries of the same version are compared.
   */
  history: z
    .array(z.object({ at: z.string(), score: z.number().int().min(0).max(100).nullable(), v: z.number().int().default(1) }))
    .max(HISTORY_LIMIT)
    .default([]),
  /**
   * The first scan that produced a score, kept for good (the history above is trimmed to 60 days):
   * the "before" of "since your first check". Set once; a scan stored before this existed reads
   * as null and gets its baseline from the next scored scan, so the owner is always shown its date.
   */
  baseline: z
    .object({
      at: z.string(),
      score: z.number().int().min(0).max(100),
      rulesVersion: z.number().int().default(1),
      /** Ids of the checks that failed then, so "fixed since" can be counted without a score. */
      failing: z.array(z.string().max(60)).max(60),
    })
    .nullable()
    .default(null),
  /**
   * Facts the scan read that Home shows (so Home never calls Google for them). EVERY field has
   * its own default, so a scan stored before a field existed still reads back (never null).
   */
  stats: z
    .object({
      customerActions: z.object({ current: z.number(), previous: z.number() }).nullable().default(null),
      /** When the owner last added a photo (ISO), as far as the last scan could read. */
      newestPhotoAt: z.string().nullable().default(null),
      /** When the newest live post was made (ISO). */
      newestPostAt: z.string().nullable().default(null),
      /** Weekly plan history: each week's best number of habits done (ADR 0036). */
      weeks: z.array(z.object({ start: z.string(), done: z.number().int().min(0).max(4) })).max(12).default([]),
      /** Changes Google suggested on the listing that the owner has not reviewed (refreshed every scan). */
      googleSuggestions: z
        .object({ fields: z.array(z.string().max(60)).max(20).default([]), services: z.array(z.string().max(200)).max(40).default([]) })
        .default({ fields: [], services: [] }),
      /** Services Google offers for the categories, and the ones listed now (names only; refreshed every scan). */
      serviceMenu: z
        .object({ offered: z.array(z.string().max(120)).max(60).default([]), listed: z.array(z.string().max(120)).max(100).default([]) })
        .default({ offered: [], listed: [] }),
    })
    .default({
      customerActions: null,
      newestPhotoAt: null,
      newestPostAt: null,
      weeks: [],
      googleSuggestions: { fields: [], services: [] },
      serviceMenu: { offered: [], listed: [] },
    }),
});
export type StoredScan = z.infer<typeof storedScanSchema>;

/**
 * The points each failing rule would add if fixed, as whole numbers that ADD UP EXACTLY to the
 * gap between the score and 100 (so "82, and 18 points to go" is always true and fixing
 * everything lands on 100, never past it). The gap is shared out in proportion to each rule's
 * weight, rounded by largest remainder (ties go to the more serious rule). A rule that cannot be
 * checked yet is not counted. With no score shown there are no points. A small rule can come out
 * as 0 when many fixes share a small gap; callers show no points for it. Pure.
 */
export function pointsToGain(results: readonly RuleResult[], score: number | null): Record<string, number> {
  if (score === null) return {};
  const failing = results.filter((r) => r.status === "fail");
  const weight = failing.reduce((sum, r) => sum + SEVERITY_POINTS[r.severity], 0);
  if (weight === 0) return {};

  const gap = Math.max(0, 100 - score);
  const shares = failing.map((r) => {
    const exact = (gap * SEVERITY_POINTS[r.severity]) / weight;
    return { id: r.id, severity: r.severity, whole: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let leftover = gap - shares.reduce((sum, s) => sum + s.whole, 0);
  const severityRank = new Map(RULE_SEVERITIES.map((severity, index) => [severity, index]));
  const byRemainder = [...shares].sort(
    (a, b) => b.remainder - a.remainder || (severityRank.get(a.severity) ?? 9) - (severityRank.get(b.severity) ?? 9) || a.id.localeCompare(b.id)
  );
  const gains: Record<string, number> = Object.fromEntries(shares.map((s) => [s.id, s.whole]));
  for (const share of byRemainder) {
    if (leftover <= 0) break;
    gains[share.id] += 1;
    leftover -= 1;
  }
  return gains;
}

/**
 * Build the scan to store: the result for this listing, with when each failing rule first
 * failed carried over and today's score added to the history (one entry per UTC day, so many
 * rescans in a day leave one point). A listing Google reports as unverified has no score: most
 * of the checklist cannot be read for it, and a number built from the rest would mislead. Pure.
 */
export function buildStoredScan(input: ScanInputs, previous: StoredScan | null): StoredScan {
  const result = scoreListing(input);
  const score = input.verification === "unverified" ? null : result.score;
  const today = input.now.toISOString().slice(0, 10);
  const earlier = (previous?.history ?? []).filter((entry) => entry.at.slice(0, 10) !== today);
  return {
    version: 1,
    scannedAt: input.now.toISOString(),
    score,
    confidence: result.confidence,
    checked: result.checked,
    total: result.total,
    results: result.results,
    firstFailedAt: carryFirstFailed(previous?.firstFailedAt ?? {}, result.results, input.now),
    rulesVersion: RULES_VERSION,
    history: [...earlier, { at: input.now.toISOString(), score, v: RULES_VERSION }].slice(-HISTORY_LIMIT),
    // Taken once, at the first scan that has a score (an unverified listing has none yet).
    baseline:
      previous?.baseline ??
      (score === null
        ? null
        : {
            at: input.now.toISOString(),
            score,
            rulesVersion: RULES_VERSION,
            failing: result.results.filter((r) => r.status === "fail").map((r) => r.id),
          }),
    stats: {
      customerActions: input.customerActions,
      // An unreadable photo or post list (null) keeps what the last scan knew, never erases it.
      newestPhotoAt: input.photos ? (input.photos.newestOwnerAt?.toISOString() ?? null) : (previous?.stats.newestPhotoAt ?? null),
      newestPostAt: input.posts ? (input.posts.newestAt?.toISOString() ?? null) : (previous?.stats.newestPostAt ?? null),
      weeks: previous?.stats.weeks ?? [],
      // An unreadable listing (undefined or null) keeps what the last scan knew.
      googleSuggestions: input.googleSuggestions
        ? { fields: input.googleSuggestions.fields.slice(0, 20), services: input.googleSuggestions.services.slice(0, 40) }
        : (previous?.stats.googleSuggestions ?? { fields: [], services: [] }),
      // An unreadable listing (undefined or null) keeps what the last scan knew.
      serviceMenu: input.serviceMenu
        ? { offered: input.serviceMenu.offered.slice(0, 60), listed: input.serviceMenu.listed.slice(0, 100) }
        : (previous?.stats.serviceMenu ?? { offered: [], listed: [] }),
    },
  };
}

/** How the score moved over the last week. */
export type ScoreChange = { delta: number; sinceDays: number };

/**
 * The change since the oldest scored day within the last 7 days, or null when there is no
 * earlier scored day yet (the first day, an unverified listing, or the rules changed since: only
 * days scored with the SAME rules version are compared, so changing a rule never shows up as a
 * fake gain or loss). Pure.
 */
export function scoreChange(
  history: readonly { at: string; score: number | null; v?: number }[],
  now: Date,
  version: number = RULES_VERSION
): ScoreChange | null {
  const scored = history.filter(
    (entry): entry is { at: string; score: number; v?: number } => entry.score !== null && (entry.v ?? version) === version
  );
  const latest = scored[scored.length - 1];
  if (!latest) return null;
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const baseline = scored.find((entry) => new Date(entry.at).getTime() >= weekAgo && entry !== latest);
  if (!baseline) return null;
  const sinceDays = Math.max(1, Math.round((new Date(latest.at).getTime() - new Date(baseline.at).getTime()) / DAY_MS));
  return { delta: latest.score - baseline.score, sinceDays };
}

/** Read a stored scan back; null when it is absent or not this shape. */
export function parseStoredScan(raw: unknown): StoredScan | null {
  const parsed = storedScanSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Number of rules (for tests and copy). */
export const RULE_COUNT = RULES.length;
