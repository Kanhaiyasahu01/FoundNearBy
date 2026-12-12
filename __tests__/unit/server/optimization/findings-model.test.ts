import {
  buildFacts,
  classifyFinding,
  groupFindings,
  progressSince,
  type FindingContext,
} from "@/server/optimization/findings-model";
import type { HomeTask } from "@/server/optimization/home-model";
import {
  buildStoredScan,
  parseStoredScan,
  RULES_VERSION,
  type FixKind,
  type RuleResult,
  type ScanInputs,
  type StoredScan,
} from "@/server/optimization/rules";

const NOW = new Date("2026-11-20T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const task = (id: string, fixKind: FixKind, extra: Partial<HomeTask> = {}): HomeTask => ({
  id,
  title: `Title ${id}`,
  detail: `Detail ${id}`,
  fix: "Fix it.",
  fixKind,
  severity: "medium",
  gain: 2,
  label: "Do it",
  href: "/tools/business",
  external: false,
  overdue: false,
  ...extra,
});

const ctx = (extra: Partial<FindingContext> = {}): FindingContext => ({
  improvementsRun: false,
  postsRun: false,
  canTurnOn: true,
  firstRunOpen: true,
  repliesWaiting: 0,
  ...extra,
});

describe("classifyFinding: who fixes it, from what really runs", () => {
  it("a task that already opens a draft is ready for the owner's OK", () => {
    const linked = task("description_length", "write_description", { href: "/actions/act1?queue=1" });
    expect(classifyFinding(linked, ctx())).toBe("ready");
  });

  it("descriptions and attributes are prepared only when improvements really run", () => {
    const description = task("description_length", "write_description", { external: true, href: "https://business.google.com/locations" });
    expect(classifyFinding(description, ctx({ improvementsRun: true }))).toBe("prepare");
    expect(classifyFinding(task("attributes", "attributes"), ctx({ improvementsRun: true }))).toBe("prepare");
    // Not running yet but the one tap can start it: say so instead of promising it.
    expect(classifyFinding(description, ctx())).toBe("turn_on");
  });

  it("with the AI off nothing is promised: the owner does it on Google or in the app", () => {
    const off = ctx({ canTurnOn: false });
    expect(classifyFinding(task("description_length", "write_description", { external: true }), off)).toBe("google");
    expect(classifyFinding(task("post_fresh", "write_post"), off)).toBe("quick");
  });

  it("posts depend on auto posts running, not on improvements", () => {
    expect(classifyFinding(task("post_fresh", "write_post"), ctx({ improvementsRun: true }))).toBe("turn_on");
    expect(classifyFinding(task("post_fresh", "write_post"), ctx({ postsRun: true }))).toBe("prepare");
  });

  it("replies are prepared by the review sync, and ready once drafted", () => {
    expect(classifyFinding(task("review_replies", "reply_reviews"), ctx())).toBe("prepare");
    expect(classifyFinding(task("review_replies", "reply_reviews"), ctx({ repliesWaiting: 3 }))).toBe("ready");
  });

  it("details only Google owns go to Google; the rest are quick fixes in the app", () => {
    expect(classifyFinding(task("phone", "edit_on_google", { external: true }), ctx())).toBe("google");
    // A phone, website or hours fix is made in the app now (ADR 0042), so it is a quick fix, not "Fix on Google".
    expect(classifyFinding(task("phone", "edit_contact", { external: false }), ctx())).toBe("quick");
    expect(classifyFinding(task("photo_count", "upload_photo"), ctx())).toBe("quick");
  });
});

describe("groupFindings", () => {
  const tasks = [
    task("phone", "edit_on_google", { external: true, gain: 3 }),
    task("photo_count", "upload_photo", { gain: 4 }),
    task("review_replies", "reply_reviews", { gain: 5 }),
    task("post_fresh", "write_post", { gain: 6 }),
  ];

  it("orders groups ready, prepare, turn on, quick, google; leaves empty ones out; adds up points", () => {
    const groups = groupFindings(tasks, ctx());
    expect(groups.map((g) => g.key)).toEqual(["prepare", "turn_on", "quick", "google"]);
    expect(groups.find((g) => g.key === "turn_on")?.gain).toBe(6);
    expect(groups.reduce((sum, g) => sum + g.gain, 0)).toBe(18);
  });

  it("says where to switch it on depending on whether the Turn on card is still open", () => {
    const open = groupFindings(tasks, ctx({ firstRunOpen: true })).find((g) => g.key === "turn_on");
    const closed = groupFindings(tasks, ctx({ firstRunOpen: false })).find((g) => g.key === "turn_on");
    expect(open?.hint).toContain("Enable all below");
    expect(closed?.hint).toContain("Automation");
  });

  it("returns nothing for no tasks", () => {
    expect(groupFindings([], ctx())).toEqual([]);
  });
});

describe("buildFacts: only what was read, no guesses", () => {
  it("states customer actions and review facts, and skips absent data", () => {
    expect(buildFacts({ customerActions: null, reviews: null })).toEqual([]);
    expect(buildFacts({ customerActions: { current: 0, previous: 0 }, reviews: { total: 0, averageRating: null, replied: 0, unansweredOverSevenDays: 0 } })).toEqual([]);
    const facts = buildFacts({
      customerActions: { current: 40, previous: 30 },
      reviews: { total: 52, averageRating: 4.26, replied: 30, unansweredOverSevenDays: 1 },
    });
    expect(facts).toEqual([
      "40 customer actions in the last 28 days (30 in the 28 days before). A customer action is a call, a direction request or a website click.",
      "4.3 stars from 52 reviews, 30 replied to.",
      "1 review has waited over a week for a reply.",
    ]);
  });
});

/** A verified, fully passing listing, so a scan can be built and then edited for each case. */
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
const weak: ScanInputs = { ...good, now: daysAgo(10), phone: null, serviceCount: 0, attributeCount: 0 };

describe("baseline: the first scored scan is kept for good", () => {
  it("is taken at the first scored scan with the checks that failed then", () => {
    const first = buildStoredScan(weak, null);
    expect(first.baseline).toMatchObject({ at: weak.now.toISOString(), score: first.score, rulesVersion: RULES_VERSION });
    expect(first.baseline?.failing).toEqual(expect.arrayContaining(["phone", "services", "attributes"]));
  });

  it("is never replaced by a later scan", () => {
    const first = buildStoredScan(weak, null);
    const later = buildStoredScan(good, first);
    expect(later.baseline).toEqual(first.baseline);
  });

  it("waits for a scored scan: an unverified listing has no baseline yet", () => {
    const unverified = buildStoredScan({ ...weak, verification: "unverified" }, null);
    expect(unverified.score).toBeNull();
    expect(unverified.baseline).toBeNull();
    // Once verified, the next scan takes it, with its own date.
    expect(buildStoredScan(good, unverified).baseline?.at).toBe(good.now.toISOString());
  });

  it("a scan stored before baselines existed still reads back, with no baseline", () => {
    const stored: Record<string, unknown> = JSON.parse(JSON.stringify(buildStoredScan(good, null)));
    delete stored.baseline;
    const parsed = parseStoredScan(stored);
    expect(parsed).not.toBeNull();
    expect(parsed?.baseline).toBeNull();
  });
});

describe("progressSince", () => {
  it("is null with no scan or no baseline", () => {
    expect(progressSince(null)).toBeNull();
    const old = parseStoredScan({ ...JSON.parse(JSON.stringify(buildStoredScan(good, null))), baseline: undefined });
    expect(progressSince(old)).toBeNull();
  });

  it("counts the checks that failed at the start and pass now, and the score change", () => {
    const first = buildStoredScan(weak, null);
    const now = buildStoredScan(good, first);
    const progress = progressSince(now);
    expect(progress?.fromScore).toBe(first.score);
    expect(progress?.toScore).toBe(100);
    expect(progress?.delta).toBe(100 - (first.score ?? 0));
    expect(progress?.fixed).toBe(first.baseline?.failing.length);
    expect(progress?.fixedTitles.length).toBeGreaterThan(0);
    expect(progress?.hasProgress).toBe(true);
  });

  it("has nothing to show on the first day", () => {
    const first = buildStoredScan(weak, null);
    expect(progressSince(first)).toMatchObject({ fixed: 0, delta: 0, hasProgress: false });
  });

  it("a score drop with nothing fixed is not progress, so Home shows no green card", () => {
    const first = buildStoredScan(good, null);
    const worse = buildStoredScan({ ...good, now: daysAgo(-5), phone: null, serviceCount: 0 }, first);
    const progress = progressSince(worse);
    expect(progress?.delta).toBeLessThan(0);
    expect(progress?.fixed).toBe(0);
    expect(progress?.hasProgress).toBe(false);
  });

  it("never shows a rules change as a gain or a loss, but still counts fixes by id", () => {
    const first = buildStoredScan(weak, null);
    const now: StoredScan = { ...buildStoredScan(good, first), rulesVersion: RULES_VERSION + 1 };
    const progress = progressSince(now);
    expect(progress?.delta).toBeNull();
    expect(progress?.fixed).toBeGreaterThan(0);
    expect(progress?.hasProgress).toBe(true);
  });

  it("does not count a check that was not checked now as fixed", () => {
    const first = buildStoredScan(weak, null);
    const results: RuleResult[] = first.results.map((r) => (r.id === "phone" ? { ...r, status: "not_checked" } : r));
    const progress = progressSince({ ...first, results });
    expect(progress?.fixed).toBe(0);
  });
});
