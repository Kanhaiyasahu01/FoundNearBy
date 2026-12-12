import {
  buildStoredScan,
  buildTasks,
  carryFirstFailed,
  HISTORY_LIMIT,
  parseStoredScan,
  pointsToGain,
  RULES_VERSION,
  scoreChange,
  scoreListing,
  type ScanInputs,
} from "@/server/optimization/rules";

const NOW = new Date("2026-11-20T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

/** A listing that passes every rule. */
const good: ScanInputs = {
  now: NOW,
  verification: "verified",
  businessType: "STOREFRONT",
  phone: "+91 98765 43210",
  website: "https://shop.example",
  hasAddress: true,
  description:
    "Green Leaf Center is a family-run pharmacy and general store in Jogipur. We stock prescription medicines, health supplements, baby care products and daily essentials, and we deliver across Jogipur and nearby villages within the day. Our staff speak Hindi and English and are happy to help you read a prescription or choose the right product for your family. Visit us any day of the week for friendly advice and fair service you can trust every single time, with unhurried help for older customers and clear answers for every question you bring to the counter.",
  categoryWords: ["pharmacy"],
  locality: "Jogipur",
  hasPrimaryCategory: true,
  additionalCategories: 3,
  serviceCount: 9,
  attributeCount: 12,
  openDays: 7,
  photos: { total: 60, newestOwnerAt: daysAgo(3) },
  posts: { liveLast90: 12, newestAt: daysAgo(2) },
  reviews: { total: 20, averageRating: 4.8, replied: 20, unansweredOverSevenDays: 0, inLast90Days: 6 },
  automation: { autoReplyHighStars: true, autoPosts: true },
  customerActions: { current: 60, previous: 55 },
};

describe("scoreListing", () => {
  it("scores a complete, active listing 100 with every rule checked", () => {
    const scan = scoreListing(good);
    expect(scan.results.filter((r) => r.status === "fail").map((r) => r.id)).toEqual([]);
    expect(scan.score).toBe(100);
    expect(scan.confidence).toBe("full");
  });

  it("leaves rules whose data could not be read out of the score instead of failing them", () => {
    const scan = scoreListing({ ...good, photos: null, posts: null, attributeCount: null, reviews: null });
    const skipped = scan.results.filter((r) => r.status === "not_checked").map((r) => r.id);
    expect(skipped).toEqual(expect.arrayContaining(["photo_count", "photo_fresh", "post_fresh", "post_volume", "attributes", "review_rating"]));
    expect(scan.score).toBe(100);
    expect(scan.confidence).toBe("partial");
  });

  it("shows no number when fewer than half the rules could be checked", () => {
    const scan = scoreListing({
      ...good,
      verification: "unknown",
      attributeCount: null,
      photos: null,
      posts: null,
      reviews: null,
      description: null,
      automation: null,
      customerActions: null,
      openDays: null,
      phone: null,
    });
    expect(scan.confidence).toBe("low");
    expect(scan.score).toBeNull();
  });

  it("drops the score when important things are missing (Harsh-like: no posts, few reviews, short description)", () => {
    const scan = scoreListing({
      ...good,
      description: "A shop.",
      posts: { liveLast90: 0, newestAt: null },
      reviews: { total: 12, averageRating: 4.8, replied: 12, unansweredOverSevenDays: 0, inLast90Days: 1 },
      additionalCategories: 1,
    });
    expect(scan.score).toBeLessThan(90);
    expect(scan.results.filter((r) => r.status === "fail").map((r) => r.id)).toEqual(
      expect.arrayContaining(["post_fresh", "post_volume", "review_recent", "description_length", "extra_categories"])
    );
  });
});

describe("automation and visibility rules", () => {
  const failed = (input: ScanInputs) => scoreListing(input).results.filter((r) => r.status === "fail").map((r) => r.id);

  it("rewards replies that go out on their own for 4 to 5 stars, and auto posts, and nothing else about AI", () => {
    expect(failed({ ...good, automation: { autoReplyHighStars: false, autoPosts: true } })).toEqual(["auto_replies"]);
    expect(failed({ ...good, automation: { autoReplyHighStars: true, autoPosts: false } })).toEqual(["auto_posts"]);
  });

  it("leaves the automation rules out when the settings could not be read", () => {
    const results = scoreListing({ ...good, automation: null }).results;
    expect(results.find((r) => r.id === "auto_replies")?.status).toBe("not_checked");
    expect(results.find((r) => r.id === "auto_posts")?.status).toBe("not_checked");
  });

  it("fails customer actions only on a sharp drop, and is not checked when the numbers are too small to compare", () => {
    expect(failed({ ...good, customerActions: { current: 30, previous: 60 } })).toEqual(["customer_actions"]);
    expect(failed({ ...good, customerActions: { current: 45, previous: 60 } })).toEqual([]);
    const small = scoreListing({ ...good, customerActions: { current: 1, previous: 6 } }).results;
    expect(small.find((r) => r.id === "customer_actions")?.status).toBe("not_checked");
    const unreadable = scoreListing({ ...good, customerActions: null }).results;
    expect(unreadable.find((r) => r.id === "customer_actions")?.status).toBe("not_checked");
  });
});

describe("rules version: changing the rules never shows up as a fake weekly change", () => {
  const entry = (days: number, score: number, v?: number) => ({ at: daysAgo(days).toISOString(), score, ...(v === undefined ? {} : { v }) });

  it("compares only days scored with the same rules version", () => {
    // Day 5 was scored with the old rules (v1): it must not be the baseline for today's v2 score.
    expect(scoreChange([entry(5, 85, 1), entry(0, 78, 2)], NOW, 2)).toBeNull();
    // Two v2 days compare normally.
    expect(scoreChange([entry(5, 70, 2), entry(0, 78, 2)], NOW, 2)).toEqual({ delta: 8, sinceDays: 5 });
  });

  it("stamps new scans with the current version and carries older days along, ignored", () => {
    const old = { ...buildStoredScan({ ...good, now: daysAgo(3) }, null), rulesVersion: 1, history: [{ at: daysAgo(3).toISOString(), score: 85, v: 1 }] };
    const next = buildStoredScan(good, old);
    expect(next.rulesVersion).toBe(RULES_VERSION);
    expect(next.history.map((h) => h.v)).toEqual([1, RULES_VERSION]);
    expect(scoreChange(next.history, NOW)).toBeNull();
  });

  it("still reads a scan stored in TODAY'S exact shape (stats with only customerActions) instead of failing to null", () => {
    const scan = buildStoredScan(good, null);
    const stored: Record<string, unknown> = JSON.parse(JSON.stringify(scan));
    // What the database holds for Harsh and Sunrise now: stats had only customerActions.
    stored.stats = { customerActions: { current: 37, previous: 30 } };
    const parsed = parseStoredScan(stored);
    expect(parsed).not.toBeNull();
    expect(parsed?.stats).toEqual({
      customerActions: { current: 37, previous: 30 },
      newestPhotoAt: null,
      newestPostAt: null,
      weeks: [],
      googleSuggestions: { fields: [], services: [] },
      // A scan stored before the services list existed reads back with an empty one, never null.
      serviceMenu: { offered: [], listed: [] },
    });
  });

  it("stores the services Google offers next to the listed ones, keeps the old ones when the listing is unreadable, and caps them", () => {
    const first = buildStoredScan(
      { ...good, serviceMenu: { offered: ["Delivery", "Vaccinations"], listed: ["Delivery"] } },
      null
    );
    expect(first.stats.serviceMenu).toEqual({ offered: ["Delivery", "Vaccinations"], listed: ["Delivery"] });

    // An unreadable listing (null or absent) keeps what the last scan knew, never erases it.
    expect(buildStoredScan({ ...good, serviceMenu: null }, first).stats.serviceMenu).toEqual(first.stats.serviceMenu);
    expect(buildStoredScan(good, first).stats.serviceMenu).toEqual(first.stats.serviceMenu);

    const many = Array.from({ length: 200 }, (_, i) => `Service ${i}`);
    const capped = buildStoredScan({ ...good, serviceMenu: { offered: many, listed: many } }, null);
    expect(capped.stats.serviceMenu.offered).toHaveLength(60);
    expect(capped.stats.serviceMenu.listed).toHaveLength(100);
    // And it still reads back: the stored shape stays inside the schema limits.
    expect(parseStoredScan(JSON.parse(JSON.stringify(capped)))).not.toBeNull();
  });

  it("carries the newest photo and post times and the week history, and keeps the old time when a list could not be read", () => {
    const first = buildStoredScan(good, null);
    expect(first.stats.newestPhotoAt).toBe(good.photos?.newestOwnerAt?.toISOString());
    expect(first.stats.newestPostAt).toBe(good.posts?.newestAt?.toISOString());
    const withWeeks = { ...first, stats: { ...first.stats, weeks: [{ start: "2026-11-16", done: 3 }] } };
    const next = buildStoredScan({ ...good, photos: null, posts: null }, withWeeks);
    expect(next.stats.newestPhotoAt).toBe(first.stats.newestPhotoAt);
    expect(next.stats.newestPostAt).toBe(first.stats.newestPostAt);
    expect(next.stats.weeks).toEqual([{ start: "2026-11-16", done: 3 }]);
  });

  it("reads a stored scan from before versioning as version 1, with no customer-action stats", () => {
    const scan = buildStoredScan(good, null);
    const legacy: Record<string, unknown> = { ...scan };
    delete legacy.rulesVersion;
    delete legacy.stats;
    legacy.history = [{ at: daysAgo(1).toISOString(), score: 80 }];
    const parsed = parseStoredScan(legacy);
    expect(parsed?.rulesVersion).toBe(1);
    expect(parsed?.history[0].v).toBe(1);
    expect(parsed?.stats).toEqual({
      customerActions: null,
      newestPhotoAt: null,
      newestPostAt: null,
      weeks: [],
      googleSuggestions: { fields: [], services: [] },
      serviceMenu: { offered: [], listed: [] },
    });
  });
});

describe("pointsToGain: the points add up to exactly what is left to 100", () => {
  const sum = (gains: Record<string, number>) => Object.values(gains).reduce((a, b) => a + b, 0);

  it("shares the gap between the score and 100, heavier rules getting more", () => {
    const scan = scoreListing({ ...good, posts: { liveLast90: 0, newestAt: null } });
    const gains = pointsToGain(scan.results, scan.score);
    expect(Object.keys(gains).sort()).toEqual(["post_fresh", "post_volume"]);
    expect(gains.post_fresh).toBeGreaterThan(gains.post_volume);
    expect(sum(gains)).toBe(100 - (scan.score ?? 0));
  });

  it("never adds past 100, whatever fails (Harsh-like and a hundred random-ish combinations)", () => {
    const fixtures: Partial<ScanInputs>[] = [
      { posts: { liveLast90: 0, newestAt: null }, additionalCategories: 1, description: "A shop.", automation: { autoReplyHighStars: false, autoPosts: false } },
      { photos: { total: 3, newestOwnerAt: daysAgo(90) }, reviews: { total: 10, averageRating: 3.5, replied: 2, unansweredOverSevenDays: 6, inLast90Days: 0 } },
      { phone: null, website: null, openDays: null, serviceCount: 0, attributeCount: 0 },
      { customerActions: { current: 10, previous: 90 }, automation: { autoReplyHighStars: false, autoPosts: true } },
    ];
    for (const fixture of fixtures) {
      const scan = scoreListing({ ...good, ...fixture });
      if (scan.score === null) continue;
      const gains = pointsToGain(scan.results, scan.score);
      expect(sum(gains)).toBe(100 - scan.score);
      expect(scan.score + sum(gains)).toBe(100);
      expect(Object.values(gains).every((points) => points >= 0 && Number.isInteger(points))).toBe(true);
    }
  });

  it("gives no points without a score, and none when nothing fails", () => {
    const scan = scoreListing({ ...good, posts: { liveLast90: 0, newestAt: null } });
    expect(pointsToGain(scan.results, null)).toEqual({});
    expect(pointsToGain(scoreListing(good).results, 100)).toEqual({});
    expect(pointsToGain([], 80)).toEqual({});
  });
});

describe("buildStoredScan: history and the unverified case", () => {
  it("keeps one history entry per day, replacing the same day's earlier score", () => {
    const first = buildStoredScan(good, null);
    const sameDay = buildStoredScan({ ...good, now: new Date("2026-11-20T18:00:00.000Z"), posts: { liveLast90: 0, newestAt: null } }, first);
    expect(sameDay.history).toHaveLength(1);
    expect(sameDay.history[0].score).toBe(sameDay.score);
    const nextDay = buildStoredScan({ ...good, now: new Date("2026-11-21T10:00:00.000Z") }, sameDay);
    expect(nextDay.history.map((h) => h.at.slice(0, 10))).toEqual(["2026-11-20", "2026-11-21"]);
  });

  it("caps the history", () => {
    let scan = buildStoredScan({ ...good, now: new Date("2026-01-01T10:00:00.000Z") }, null);
    for (let day = 1; day <= HISTORY_LIMIT + 5; day += 1) {
      scan = buildStoredScan({ ...good, now: new Date(Date.UTC(2026, 0, 1 + day, 10)) }, scan);
    }
    expect(scan.history).toHaveLength(HISTORY_LIMIT);
  });

  it("shows no score for a listing Google reports as unverified, whatever the other rules say", () => {
    const scan = buildStoredScan({ ...good, verification: "unverified", photos: null, posts: null, attributeCount: null }, null);
    expect(scan.score).toBeNull();
    expect(scan.history[0].score).toBeNull();
    expect(scan.results.find((r) => r.id === "verified")?.status).toBe("fail");
  });

  it("round-trips through the stored shape, and tolerates a stored scan from before history existed", () => {
    const scan = buildStoredScan(good, null);
    expect(parseStoredScan(JSON.parse(JSON.stringify(scan)))).toEqual(scan);
    const old: Record<string, unknown> = { ...scan };
    delete old.history;
    expect(parseStoredScan(old)?.history).toEqual([]);
    expect(parseStoredScan({ nonsense: true })).toBeNull();
  });
});

describe("scoreChange: the weekly movement", () => {
  const entry = (days: number, score: number | null) => ({ at: daysAgo(days).toISOString(), score });

  it("compares today with the oldest scored day inside the last 7 days", () => {
    expect(scoreChange([entry(10, 60), entry(6, 70), entry(3, 74), entry(0, 80)], NOW)).toEqual({ delta: 10, sinceDays: 6 });
  });

  it("is null on the first day, or when the only earlier days were not scored", () => {
    expect(scoreChange([entry(0, 80)], NOW)).toBeNull();
    expect(scoreChange([entry(2, null), entry(0, 80)], NOW)).toBeNull();
    expect(scoreChange([], NOW)).toBeNull();
  });

  it("reports a fall as a negative number", () => {
    expect(scoreChange([entry(5, 90), entry(0, 82)], NOW)?.delta).toBe(-8);
  });
});

describe("tasks", () => {
  it("lists failing rules most serious first, with a due date counted from when each first failed", () => {
    const scan = scoreListing({ ...good, verification: "unverified", posts: { liveLast90: 0, newestAt: null } });
    const firstFailed = carryFirstFailed({ verified: daysAgo(3).toISOString() }, scan.results, NOW);
    const tasks = buildTasks(scan.results, firstFailed, NOW);
    expect(tasks[0].id).toBe("verified");
    // Critical is due in a day, so after three days it is overdue.
    expect(tasks[0].overdue).toBe(true);
    expect(tasks.find((t) => t.id === "post_fresh")?.overdue).toBe(false);
  });

  it("forgets a rule once it passes, so a later failure starts a fresh clock", () => {
    const failing = scoreListing({ ...good, posts: { liveLast90: 0, newestAt: null } });
    const carried = carryFirstFailed({}, failing.results, daysAgo(10));
    const passing = scoreListing(good);
    expect(carryFirstFailed(carried, passing.results, NOW)).toEqual({});
  });
});
