import { CUSTOMER_ACTIONS_MIN_PREVIOUS } from "@/server/optimization/rules";
import {
  actionTotals,
  buildPerformanceStory,
  channelSplit,
  rangeToInstants,
  REACH_MIN_SHOWN,
  servicesGap,
  shownTotals,
  summarizeReviews,
  type MetricRow,
  type StoryInput,
} from "@/server/optimization/startup-insights-model";

const NOW = new Date("2026-11-26T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("summarizeReviews", () => {
  it("counts each star, the average, replies and the oldest review with no reply", () => {
    const snapshot = summarizeReviews(
      [
        { starRating: 5, reviewedAt: daysAgo(2), replyComment: "Thanks" },
        { starRating: 5, reviewedAt: daysAgo(40), replyComment: null },
        { starRating: 4, reviewedAt: daysAgo(10), replyComment: null },
        { starRating: 1, reviewedAt: daysAgo(3), replyComment: null },
      ],
      NOW
    );
    expect(snapshot.total).toBe(4);
    expect(snapshot.split).toEqual({ 1: 1, 2: 0, 3: 0, 4: 1, 5: 2 });
    expect(snapshot.averageRating).toBeCloseTo(3.75);
    expect(snapshot.withoutReply).toBe(3);
    expect(snapshot.oldestWithoutReplyDays).toBe(40);
    expect(snapshot.oldestWithoutReplyAt?.toISOString()).toBe(daysAgo(40).toISOString());
  });

  it("handles no reviews, unrated reviews and nothing unanswered", () => {
    expect(summarizeReviews([], NOW)).toMatchObject({ total: 0, averageRating: null, withoutReply: 0, oldestWithoutReplyDays: null });
    const unrated = summarizeReviews([{ starRating: null, reviewedAt: daysAgo(1), replyComment: "ok" }], NOW);
    expect(unrated).toMatchObject({ total: 1, averageRating: null, withoutReply: 0, oldestWithoutReplyAt: null });
    expect(unrated.split).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  });

  it("ignores a rating outside 1 to 5 and never reports a negative wait", () => {
    const snapshot = summarizeReviews([{ starRating: 9, reviewedAt: new Date(NOW.getTime() + 60_000), replyComment: null }], NOW);
    expect(snapshot.split).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    expect(snapshot.averageRating).toBeNull();
    expect(snapshot.oldestWithoutReplyDays).toBe(0);
  });
});

describe("servicesGap", () => {
  const pharmacy = ["Prescription filling", "Delivery", "Vaccinations", "Diabetes consultation"];

  it("lists Google's services the listing does not show, ignoring case and punctuation", () => {
    const gap = servicesGap({ offered: pharmacy, listed: ["delivery", "Prescription  filling."] });
    expect(gap).toEqual({ offered: 4, listed: 2, missing: ["Vaccinations", "Diabetes consultation"] });
  });

  it("does NOT treat a differently named service as a match (the card tells the owner to skip those)", () => {
    expect(servicesGap({ offered: ["Delivery"], listed: ["Home delivery"] })?.missing).toEqual(["Delivery"]);
  });

  it("is null when Google offers nothing, and empty when everything is listed", () => {
    expect(servicesGap(null)).toBeNull();
    expect(servicesGap({ offered: [], listed: ["Delivery"] })).toBeNull();
    expect(servicesGap({ offered: ["Delivery"], listed: ["Delivery"] })?.missing).toEqual([]);
  });

  it("counts a name Google repeats once", () => {
    expect(servicesGap({ offered: ["Delivery", "delivery"], listed: [] })).toMatchObject({ offered: 1, missing: ["Delivery"] });
  });
});

const row = (metric: MetricRow["metric"], total: number, previous: number | null): MetricRow => ({ metric, total, previous });

/** A full set of the seven metrics. */
const metrics = (v: { calls: number; dirs: number; web: number; sm: number; sd: number; mm: number; md: number }, prev: number | null = 0): MetricRow[] => [
  row("CALL_CLICKS", v.calls, prev),
  row("BUSINESS_DIRECTION_REQUESTS", v.dirs, prev),
  row("WEBSITE_CLICKS", v.web, prev),
  row("BUSINESS_IMPRESSIONS_MOBILE_SEARCH", v.sm, prev),
  row("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", v.sd, prev),
  row("BUSINESS_IMPRESSIONS_MOBILE_MAPS", v.mm, prev),
  row("BUSINESS_IMPRESSIONS_DESKTOP_MAPS", v.md, prev),
];

describe("actionTotals and the 'not enough data' rule", () => {
  it("uses the same threshold as the score's customer_actions check", () => {
    const base = { calls: 5, dirs: 4, web: 3, sm: 0, sd: 0, mm: 0, md: 0 };
    const enough = actionTotals(metrics(base, CUSTOMER_ACTIONS_MIN_PREVIOUS / 5));
    expect(enough.previous).toBe((CUSTOMER_ACTIONS_MIN_PREVIOUS / 5) * 3);
    // 3 metrics x previous: exactly the threshold has a trend, one less does not.
    expect(actionTotals(metrics(base, 4)).hasTrend).toBe(true); // 12
    expect(actionTotals(metrics(base, 3)).hasTrend).toBe(false); // 9
  });

  it("sums calls, directions and website clicks, and has no trend when the earlier read failed", () => {
    const totals = actionTotals(metrics({ calls: 5, dirs: 4, web: 3, sm: 1, sd: 1, mm: 1, md: 1 }, null));
    expect(totals).toMatchObject({ current: 12, previous: null, hasTrend: false, calls: 5, directions: 4, websiteClicks: 3 });
  });
});

describe("channelSplit and shownTotals", () => {
  it("splits Search against Maps with percentages that add to 100, and the share on phones", () => {
    const split = channelSplit(metrics({ calls: 0, dirs: 0, web: 0, sm: 50, sd: 10, mm: 30, md: 10 }));
    expect(split).toEqual({ total: 100, search: 60, maps: 40, searchPercent: 60, mapsPercent: 40, mobilePercent: 80 });
    const odd = channelSplit(metrics({ calls: 0, dirs: 0, web: 0, sm: 1, sd: 0, mm: 2, md: 0 }));
    expect((odd?.searchPercent ?? 0) + (odd?.mapsPercent ?? 0)).toBe(100);
  });

  it("is null when nothing was shown, never a split of zeros", () => {
    expect(channelSplit(metrics({ calls: 5, dirs: 0, web: 0, sm: 0, sd: 0, mm: 0, md: 0 }))).toBeNull();
    expect(channelSplit([])).toBeNull();
  });

  it("totals the times shown now and before", () => {
    expect(shownTotals(metrics({ calls: 0, dirs: 0, web: 0, sm: 5, sd: 5, mm: 5, md: 5 }, 2))).toEqual({ current: 20, previous: 8 });
  });
});

describe("rangeToInstants: updates are counted over exactly the days the numbers cover", () => {
  it("runs from the first day's midnight to the midnight after the last day (28 whole days)", () => {
    // On 2026-11-26 the numbers cover 2026-10-29 to 2026-11-25 (the 28 full UTC days ending yesterday).
    const { from, to } = rangeToInstants({
      startDate: { year: 2026, month: 10, day: 29 },
      endDate: { year: 2026, month: 11, day: 25 },
    });
    expect(from.toISOString()).toBe("2026-10-29T00:00:00.000Z");
    expect(to.toISOString()).toBe("2026-11-26T00:00:00.000Z");
    expect((to.getTime() - from.getTime()) / 86_400_000).toBe(28);
  });

  it("crosses a month and a year end", () => {
    const { from, to } = rangeToInstants({
      startDate: { year: 2026, month: 12, day: 5 },
      endDate: { year: 2027, month: 1, day: 1 },
    });
    expect(from.toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(to.toISOString()).toBe("2027-01-02T00:00:00.000Z");
  });
});

describe("buildPerformanceStory", () => {
  const topFix = { label: "Add services", href: "/tools/business", external: false };
  const input = (over: Partial<StoryInput> = {}): StoryInput => ({
    actions: { current: 30, previous: 20, hasTrend: true, calls: 10, directions: 10, websiteClicks: 10 },
    shown: { current: 600, previous: 500 },
    sentLast28Days: 0,
    openFixes: 3,
    potentialGain: 12,
    topFix,
    ...over,
  });

  it("says a rise plainly and points at the top open fix", () => {
    const story = buildPerformanceStory(input());
    expect(story.tone).toBe("up");
    expect(story.headline).toBe("Customer actions are up by 10");
    expect(story.detail).toContain(
      "30 customer actions in the last 28 days (10 calls, 10 direction requests and 10 website clicks), 20 in the 28 days before"
    );
    expect(story.keepGoing).toContain("3 fixes are still open, worth up to 12 points");
    expect(story.cta).toEqual(topFix);
  });

  it("never reads a total as one of its parts: 44 actions that include 0 calls is not '44 calls' (seen on the real Sunrise Medical Home)", () => {
    const story = buildPerformanceStory(
      input({ actions: { current: 44, previous: 39, hasTrend: true, calls: 0, directions: 35, websiteClicks: 9 } })
    );
    expect(story.detail).toBe(
      "44 customer actions in the last 28 days (0 calls, 35 direction requests and 9 website clicks), 39 in the 28 days before."
    );
    expect(story.detail).not.toMatch(/44 calls/);
  });

  it("uses plain words for the business, not the word 'listing'", () => {
    const stories = [
      buildPerformanceStory(input()),
      buildPerformanceStory(input({ openFixes: 0, potentialGain: 0, topFix: null })),
      buildPerformanceStory(input({ actions: { current: 0, previous: 0, hasTrend: false, calls: 0, directions: 0, websiteClicks: 0 } })),
    ];
    for (const story of stories) {
      expect(`${story.headline} ${story.detail} ${story.reach ?? ""} ${story.keepGoing}`).not.toMatch(/listing/i);
    }
  });

  it("says a drop plainly, without a reason", () => {
    const story = buildPerformanceStory(input({ actions: { current: 10, previous: 30, hasTrend: true, calls: 4, directions: 3, websiteClicks: 3 } }));
    expect(story.tone).toBe("down");
    expect(story.headline).toBe("Customer actions are down by 20");
    expect(`${story.detail} ${story.keepGoing} ${story.reach ?? ""}`).not.toMatch(/because|due to|caused|result of/i);
  });

  it("calls a small move steady", () => {
    expect(buildPerformanceStory(input({ actions: { current: 21, previous: 20, hasTrend: true, calls: 7, directions: 7, websiteClicks: 7 } })).tone).toBe("steady");
  });

  it("is 'still building' with too few numbers, and never states a trend", () => {
    const none = buildPerformanceStory(input({ actions: { current: 0, previous: 0, hasTrend: false, calls: 0, directions: 0, websiteClicks: 0 } }));
    expect(none.tone).toBe("building");
    expect(none.headline).toBe("Your numbers are still building");
    expect(none.detail).toContain("has not recorded any calls, direction requests or website clicks for your business");
    const few = buildPerformanceStory(input({ actions: { current: 4, previous: 2, hasTrend: false, calls: 2, directions: 1, websiteClicks: 1 } }));
    expect(few.tone).toBe("building");
    expect(few.detail).toContain("4 customer actions in the last 28 days (2 calls, 1 direction request and 1 website click)");
    expect(few.detail).toContain("too few to call a trend");
    expect(few.headline).not.toMatch(/up|down/);
  });

  it("shows FoundNearBy's work beside the numbers, not as their cause", () => {
    const story = buildPerformanceStory(input({ sentLast28Days: 3 }));
    expect(story.detail).toContain("FoundNearBy sent 3 updates to Google in the same 28 days.");
    expect(story.detail).not.toMatch(/because|due to|caused|thanks to/i);
    expect(buildPerformanceStory(input({ sentLast28Days: 1 })).detail).toContain("1 update to Google");
    expect(buildPerformanceStory(input({ sentLast28Days: 0 })).detail).not.toContain("FoundNearBy sent");
  });

  it("counts times SHOWN, never people, and only when there is enough to say", () => {
    const story = buildPerformanceStory(input({ shown: { current: 600, previous: 500 } }));
    expect(story.reach).toContain("shown 600 times");
    expect(story.reach).toContain("every 20 times shown");
    expect(story.reach).toContain("counts one person on Search and on Maps twice");
    expect(story.reach).not.toMatch(/\bpeople\b|1 in/i);
    // Real Sunrise Medical numbers (2026-11-26): 54 times shown, 44 actions. No "one for every 1 times shown".
    const small = buildPerformanceStory(
      input({ shown: { current: 54, previous: 62 }, actions: { current: 44, previous: 39, hasTrend: true, calls: 0, directions: 35, websiteClicks: 9 } })
    );
    expect(small.reach).toBe(
      "Your business was shown 54 times on Google, with 44 customer actions. Google counts one person on Search and on Maps twice, so treat this as a guide."
    );
    expect(small.reach).not.toMatch(/for every/);
    // Exactly 2 shown per action is a real ratio.
    expect(
      buildPerformanceStory(input({ shown: { current: 100, previous: 80 }, actions: { current: 50, previous: 40, hasTrend: true, calls: 20, directions: 20, websiteClicks: 10 } })).reach
    ).toContain("for every 2 times shown");
    expect(buildPerformanceStory(input({ shown: { current: REACH_MIN_SHOWN - 1, previous: null } })).reach).toBeNull();
    expect(
      buildPerformanceStory(input({ actions: { current: 0, previous: 12, hasTrend: true, calls: 0, directions: 0, websiteClicks: 0 } })).reach
    ).toBeNull();
  });

  it("with nothing open, says to keep the weekly habits going and points at the score", () => {
    const story = buildPerformanceStory(input({ openFixes: 0, potentialGain: 0, topFix: null }));
    expect(story.keepGoing).toContain("Your fixes are done");
    expect(story.cta).toEqual({ label: "See your score", href: "/tools/score", external: false });
  });

  it("falls back to the score page when fixes are open but none is available to point at", () => {
    expect(buildPerformanceStory(input({ topFix: null })).cta.href).toBe("/tools/score");
  });

  it("uses a singular when one fix is open", () => {
    expect(buildPerformanceStory(input({ openFixes: 1, potentialGain: 4 })).keepGoing).toContain("1 fix is still open");
  });
});
