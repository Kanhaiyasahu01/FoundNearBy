import type { BusinessSnapshot } from "@/server/business/access";

export type MissingItem = {
  key: string;
  label: string;
  /** Why we ask — the module spec requires explaining requested information. */
  hint: string;
  /** Where the owner completes it: one tap or one short screen. */
  href: string;
  /** Points this item adds; the list is ranked by it. */
  points: number;
};

export type Completeness = {
  percent: number;
  /** Ranked: biggest gain first, then declaration order. */
  missing: readonly MissingItem[];
};

export type CompletenessOptions = {
  /** True when a GBP provider is configured, so "Connect Google" can be offered. */
  googleConnectAvailable?: boolean;
};

/** Required facts together are worth 60%; the rest are optional boosters (40%). */
const STARTER_POINTS = 60;

type OptionalCheck = {
  key: string;
  points: number;
  isDone: (business: BusinessSnapshot, options: CompletenessOptions) => boolean;
  describe: (options: CompletenessOptions) => Omit<MissingItem, "key" | "points">;
};

/**
 * Optional boosters. Opening hours and photos are planned but intentionally
 * absent: there is no hours/photo data model yet, and a check we cannot
 * satisfy honestly would only nag owners. They join this list with their model.
 */
const OPTIONAL_CHECKS: readonly OptionalCheck[] = [
  {
    key: "google",
    points: 10,
    // Connected counts; a pasted link only counts while Connect is not offered.
    isDone: (business, options) => {
      const channel = business.location?.channels.find(
        (entry) => entry.channel === "GOOGLE_BUSINESS_PROFILE"
      );
      if (!channel) return false;
      return (
        channel.status === "CONNECTED" || !options.googleConnectAvailable
      );
    },
    describe: (options) =>
      options.googleConnectAvailable
        ? {
            label: "Connect your Google Business Profile",
            hint: "Bring in your Google profile details. We never change anything on Google without your approval.",
            href: "/connect-google",
          }
        : {
            label: "Link your Google Business Profile",
            hint: "Paste your Google Maps link so we can review it. We never change anything on Google without your approval.",
            href: "/business",
          },
  },
  {
    key: "description",
    points: 10,
    isDone: (business) => Boolean(business.description),
    describe: () => ({
      label: "Add a short description",
      hint: "Helps customers and search engines understand what you do.",
      href: "/business",
    }),
  },
  {
    key: "website",
    points: 8,
    isDone: (business) => Boolean(business.website),
    describe: () => ({
      label: "Add your website",
      hint: "Lets us check how you appear online. No website? We can build one later.",
      href: "/business",
    }),
  },
  {
    key: "address",
    points: 8,
    // Service-area businesses legitimately have no public address.
    isDone: (business) =>
      business.type === "SERVICE_AREA" || Boolean(business.location?.address),
    describe: () => ({
      label: "Add your full address",
      hint: "Customers use it to find and visit you. Not needed if you travel to customers.",
      href: "/business",
    }),
  },
  {
    key: "email",
    points: 4,
    isDone: (business) => Boolean(business.location?.email),
    describe: () => ({
      label: "Add a business email",
      hint: "A second way for customers to reach you, and a place for reports.",
      href: "/business",
    }),
  },
];

/**
 * Score a profile and list what is still missing, biggest gain first. The
 * required part is all-or-nothing (it gates entry); optional items only ever
 * add to the score, so nothing here can block an owner from using the product.
 */
export function computeCompleteness(
  business: BusinessSnapshot,
  options: CompletenessOptions = {}
): Completeness {
  const starterDone =
    Boolean(business.name && business.category && business.location?.city) &&
    business.services.length > 0 &&
    Boolean(business.location?.phone || business.location?.whatsapp);

  let percent = starterDone ? STARTER_POINTS : 0;
  const missing: MissingItem[] = [];

  for (const check of OPTIONAL_CHECKS) {
    if (check.isDone(business, options)) {
      percent += check.points;
    } else {
      missing.push({
        key: check.key,
        points: check.points,
        ...check.describe(options),
      });
    }
  }

  // Stable sort keeps declaration order for equal points.
  missing.sort((a, b) => b.points - a.points);

  return { percent: Math.min(100, percent), missing };
}
