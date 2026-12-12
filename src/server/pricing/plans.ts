/**
 * The four FoundNearBy plans and what each includes: the single source for the pricing page, the home
 * teaser and the pricing docs, so the numbers and the "built or coming soon" labels never drift apart.
 * Prices are proposals; they are US dollars.
 * Pure data and helpers, no I/O.
 */

/** The four plans, in the order they are shown. */
export const PLAN_IDS = ["website", "website-profile", "essentials", "growth"] as const;
/** One of the four plans. */
export type PlanId = (typeof PLAN_IDS)[number];

/** How a plan is paid for. */
export type Billing = "one_time" | "monthly";

/**
 * Whether a plan can be started today. Only Essentials has a finished product behind it, and it opens to
 * early customers through the free audit; the plans that need the website or the analytics are not built yet.
 */
export type PlanStatus = "early_access" | "coming_soon";

/** Whether a feature is built and working ("ready") or still to come ("coming_soon"). */
export type FeatureStatus = "ready" | "coming_soon";

/** One plan on the pricing page. */
export type Plan = {
  id: PlanId;
  name: string;
  billing: Billing;
  /** US dollars: the one-time price, or the price per month. */
  priceUsd: number;
  /** US dollars per year for a monthly plan paid yearly; null for a one-time plan. */
  yearlyUsd: number | null;
  status: PlanStatus;
  /** One line on what the plan is for. */
  tagline: string;
  /** Who it suits. */
  audience: string;
  /** The few things to show on the card; the full list is in `FEATURE_GROUPS`. */
  highlights: readonly string[];
  /** A short note under the highlights (a condition or an extra), or null. */
  note: string | null;
  /** Shown as the recommended plan. */
  popular: boolean;
};

/** Essentials per month in rupees, for gateways that bill in INR. A proposal, like the dollar prices. */
export const ESSENTIALS_PRICE_INR = 5999;

/** Months charged when a monthly plan is paid for a year: two months are free. */
export const YEARLY_MONTHS_CHARGED = 10;

/** The yearly price of a monthly plan: ten months for twelve. */
export function yearlyPriceUsd(monthlyUsd: number): number {
  return monthlyUsd * YEARLY_MONTHS_CHARGED;
}

/** The plans, in display order. */
export const PLANS: readonly Plan[] = [
  {
    id: "website",
    name: "Website",
    billing: "one_time",
    priceUsd: 699,
    yearlyUsd: null,
    status: "coming_soon",
    tagline: "A fast website that brings customers to your door.",
    audience: "For a business with no website, or one that is out of date.",
    highlights: [
      "A mobile-first website of up to 5 pages",
      "Your services, hours, map and WhatsApp button",
      "Basic search set-up: titles, descriptions and structured data",
      "Hosting and your domain for the first year",
    ],
    note: "Hosting and domain renew at $59 a year after the first year.",
    popular: false,
  },
  {
    id: "website-profile",
    name: "Website + Google profile",
    billing: "one_time",
    priceUsd: 999,
    yearlyUsd: null,
    status: "coming_soon",
    tagline: "Get fully online: a website and a strong Google profile, set up once.",
    audience: "For a new business, or one that wants it all done for it.",
    highlights: [
      "Everything in Website",
      "Your Google profile set up, completed and optimised once",
      "Description, services, categories and photos in place",
      "Your first month of Essentials included",
    ],
    note: "Then keep it growing with a monthly plan.",
    popular: false,
  },
  {
    id: "essentials",
    name: "Essentials",
    billing: "monthly",
    priceUsd: 69,
    yearlyUsd: yearlyPriceUsd(69),
    status: "early_access",
    tagline: "Your Google profile, kept active every week.",
    audience: "For any local business that wants more calls, visits and trust from Google.",
    highlights: [
      "Replies to your reviews in your voice, in Hindi or English",
      "Posts and photos on a steady schedule",
      "Weekly profile improvements and a visibility score",
      "Ask-for-review kit with WhatsApp message and QR code",
      "You approve every change before it reaches Google",
    ],
    note: null,
    popular: true,
  },
  {
    id: "growth",
    name: "Growth",
    billing: "monthly",
    priceUsd: 99,
    yearlyUsd: yearlyPriceUsd(99),
    status: "coming_soon",
    tagline: "Everything in Essentials, plus advanced profile tools and a website that keeps improving.",
    audience: "For a business that wants to be found on Google, on the web and by AI assistants.",
    highlights: [
      "Everything in Essentials",
      "Festival and season posts, post buttons and search keywords",
      "Website analytics, monthly reports and keyword tracking",
      "SEO, AEO and GEO work on your website",
      "Your website improved every month from the traffic and reports",
    ],
    note: "Needs a website: ours or your own.",
    popular: false,
  },
];

/** One row in the comparison table. */
export type PlanFeature = {
  label: string;
  /** A short plain-language explanation shown under the label, or null. */
  hint: string | null;
  status: FeatureStatus;
  /** The plans that include it. */
  plans: readonly PlanId[];
};

/** A titled group of features. */
export type FeatureGroup = {
  title: string;
  features: readonly PlanFeature[];
};

const BOTH_MONTHLY: readonly PlanId[] = ["essentials", "growth"];
const BOTH_ONE_TIME: readonly PlanId[] = ["website", "website-profile"];

/**
 * Every feature by plan. A feature is "ready" only when it is built and working; everything else is
 * "coming_soon" and is shown that way on the page. Wording describes the work, never a ranking result.
 */
export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    title: "Website",
    features: [
      { label: "Mobile-first website, up to 5 pages", hint: null, status: "coming_soon", plans: BOTH_ONE_TIME },
      { label: "Hosting and domain, first year", hint: null, status: "coming_soon", plans: BOTH_ONE_TIME },
      { label: "Basic search set-up", hint: "Titles, descriptions and structured data", status: "coming_soon", plans: BOTH_ONE_TIME },
    ],
  },
  {
    title: "Google profile set-up",
    features: [
      { label: "Profile set up and optimised", hint: "Completed once, then improved every week on the monthly plans", status: "ready", plans: ["website-profile", "essentials", "growth"] },
      { label: "First month of Essentials included", hint: null, status: "ready", plans: ["website-profile"] },
    ],
  },
  {
    title: "Google profile, every week",
    features: [
      { label: "Visibility score and weekly plan", hint: "What to fix, with points", status: "ready", plans: BOTH_MONTHLY },
      { label: "Weekly profile improvements", hint: "Description and attributes, for your OK", status: "ready", plans: BOTH_MONTHLY },
      { label: "Review replies in your voice", hint: "Hindi, Hinglish or English; rules per star rating", status: "ready", plans: BOTH_MONTHLY },
      { label: "Ask-for-review kit", hint: "Ready WhatsApp or SMS message, link and QR code", status: "ready", plans: BOTH_MONTHLY },
      { label: "Posts, written and scheduled", hint: "On a weekly autopilot or as a series", status: "ready", plans: BOTH_MONTHLY },
      { label: "Photos on a steady schedule", hint: "From your phone, with tags and captions", status: "ready", plans: BOTH_MONTHLY },
      { label: "Change alerts", hint: "Know when someone edits your Google profile, and put it back", status: "ready", plans: BOTH_MONTHLY },
      { label: "Calls, directions and website clicks", hint: "Compared with the previous period", status: "ready", plans: BOTH_MONTHLY },
      { label: "You approve every change", hint: "Nothing reaches Google without your OK, except 4 and 5 star replies if you switch that on", status: "ready", plans: BOTH_MONTHLY },
    ],
  },
  {
    title: "Advanced Google profile",
    features: [
      { label: "Festival and season posts", hint: "Offers timed to Diwali, Eid, weddings and more", status: "coming_soon", plans: ["growth"] },
      { label: "Call, Book, Order and Sign-up buttons on posts", hint: null, status: "coming_soon", plans: ["growth"] },
      { label: "Search keywords people used to find you", hint: null, status: "coming_soon", plans: ["growth"] },
      { label: "Reminders and alerts on your phone", hint: "WhatsApp or email", status: "coming_soon", plans: ["growth"] },
      { label: "Competitor and ranking tracking", hint: "Where you show up on the map, and who is near you", status: "coming_soon", plans: ["growth"] },
    ],
  },
  {
    title: "Website growth",
    features: [
      { label: "Website analytics", hint: "Visitors, where they came from, which pages they read", status: "coming_soon", plans: ["growth"] },
      { label: "Monthly report in plain language", hint: null, status: "coming_soon", plans: ["growth"] },
      { label: "Keyword tracking", hint: null, status: "coming_soon", plans: ["growth"] },
      { label: "SEO fixes", hint: "Speed, titles, structure and local pages", status: "coming_soon", plans: ["growth"] },
      { label: "AEO: answer engine optimisation", hint: "Your site laid out so AI assistants and answer boxes can quote it", status: "coming_soon", plans: ["growth"] },
      { label: "GEO: generative engine optimisation", hint: "Clear facts and structure so AI search can find and cite your business", status: "coming_soon", plans: ["growth"] },
      { label: "Website improved every month", hint: "Changes chosen from your traffic and reports", status: "coming_soon", plans: ["growth"] },
    ],
  },
];

/** The plan with this id. Throws on an unknown id, which is a programming error. */
export function planById(id: PlanId): Plan {
  const plan = PLANS.find((candidate) => candidate.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

/** The monthly plans, then the one-time plans: the order the pricing page shows them in. */
export function plansByBilling(): { monthly: Plan[]; oneTime: Plan[] } {
  return {
    monthly: PLANS.filter((plan) => plan.billing === "monthly"),
    oneTime: PLANS.filter((plan) => plan.billing === "one_time"),
  };
}

/** Dollars the yearly price saves against twelve months, for a monthly plan; 0 for a one-time plan. */
export function yearlySavingUsd(plan: Plan): number {
  return plan.yearlyUsd === null ? 0 : plan.priceUsd * 12 - plan.yearlyUsd;
}

/** An amount in US dollars, for example 1990 becomes "$1,990". */
export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** Whether a plan includes a feature. */
export function includes(feature: PlanFeature, planId: PlanId): boolean {
  return feature.plans.includes(planId);
}

/** How many features a plan includes, and how many of those are ready today. */
export function featureCounts(planId: PlanId): { total: number; ready: number } {
  let total = 0;
  let ready = 0;
  for (const group of FEATURE_GROUPS) {
    for (const feature of group.features) {
      if (!includes(feature, planId)) continue;
      total += 1;
      if (feature.status === "ready") ready += 1;
    }
  }
  return { total, ready };
}
