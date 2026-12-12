import {
  buildHomeScoreModel,
  buildScoreBreakdown,
  buildScoreTiles,
  describeChange,
  FIX_ACTIONS,
  GOOGLE_LISTINGS_URL,
} from "@/server/optimization/home-model";
import { FIX_KINDS, buildStoredScan, type ScanInputs } from "@/server/optimization/rules";

const NOW = new Date("2026-11-20T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const listing: ScanInputs = {
  now: NOW,
  verification: "verified",
  businessType: "STOREFRONT",
  phone: "+91 98765 43210",
  website: "https://shop.example",
  hasAddress: true,
  description: "A pharmacy in Jogipur.",
  categoryWords: ["pharmacy"],
  locality: "Jogipur",
  hasPrimaryCategory: true,
  additionalCategories: 1,
  serviceCount: 9,
  attributeCount: 20,
  openDays: 7,
  photos: { total: 121, newestOwnerAt: daysAgo(13) },
  posts: { liveLast90: 0, newestAt: null },
  reviews: { total: 12, averageRating: 4.8, replied: 12, unansweredOverSevenDays: 0, inLast90Days: 1 },
  automation: { autoReplyHighStars: false, autoPosts: false },
  customerActions: { current: 37, previous: 30 },
};

describe("buildHomeScoreModel", () => {
  it("is pending before the first scan", () => {
    expect(buildHomeScoreModel(null, NOW)).toEqual({ state: "pending", score: null, change: null, tasks: [], potentialGain: 0 });
  });

  it("shows a score, tasks with their points and where each one leads", () => {
    const model = buildHomeScoreModel(buildStoredScan(listing, null), NOW);
    expect(model.state).toBe("scored");
    expect(model.score).toBeLessThan(100);
    expect(model.tasks.length).toBeGreaterThan(0);
    expect(model.tasks.every((t) => t.gain >= 0 && t.label && t.href)).toBe(true);
    // The points add up to exactly what is left to 100: "82, 18 to go" is always true.
    expect(model.potentialGain).toBe(model.tasks.reduce((sum, t) => sum + t.gain, 0));
    expect((model.score ?? 0) + model.potentialGain).toBe(100);
    const post = model.tasks.find((t) => t.id === "post_fresh");
    expect(post).toMatchObject({ href: "/tools/posts", external: false });
  });

  it("has no score for an unverified listing and puts verification first", () => {
    const model = buildHomeScoreModel(
      buildStoredScan({ ...listing, verification: "unverified", photos: null, posts: null, attributeCount: null }, null),
      NOW
    );
    expect(model.state).toBe("unverified");
    expect(model.score).toBeNull();
    // No score, so no points either.
    expect(model.potentialGain).toBe(0);
    expect(model.tasks.every((t) => t.gain === 0)).toBe(true);
    expect(model.tasks[0]).toMatchObject({ id: "verified", href: GOOGLE_LISTINGS_URL, external: true });
  });

  it("says 'limited' (not unverified) when too little could be read for another reason", () => {
    const model = buildHomeScoreModel(
      buildStoredScan({ ...listing, verification: "unknown", attributeCount: null, photos: null, posts: null, reviews: null, description: null }, null),
      NOW
    );
    expect(model.state).toBe("limited");
    expect(model.score).toBeNull();
  });
});

describe("buildScoreBreakdown: the whole list behind the score", () => {
  it("lists EVERY fix (not just the few Home shows), what passes and what is not checked", () => {
    const scan = buildStoredScan({ ...listing, photos: null }, null);
    const breakdown = buildScoreBreakdown(scan, NOW);
    expect(breakdown.model.tasks.length).toBeGreaterThan(3);
    expect(breakdown.model.tasks).toHaveLength(scan.results.filter((r) => r.status === "fail").length);
    expect(breakdown.passed.length).toBe(scan.results.filter((r) => r.status === "pass").length);
    expect(breakdown.notChecked.map((r) => r.id)).toEqual(expect.arrayContaining(["photo_count", "photo_fresh"]));
    expect(breakdown.checked + breakdown.notChecked.length).toBe(breakdown.total);
    expect(breakdown.scannedAt).toBe(scan.scannedAt);
  });

  it("orders passing checks most serious first", () => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 } as const;
    const { passed } = buildScoreBreakdown(buildStoredScan(listing, null), NOW);
    const ranks = passed.map((r) => order[r.severity]);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it("is empty before the first scan", () => {
    expect(buildScoreBreakdown(null, NOW)).toMatchObject({ passed: [], notChecked: [], checked: 0, total: 0, scannedAt: null });
  });
});

describe("phone, website and hours (ADR 0042)", () => {
  const missing: ScanInputs = { ...listing, phone: null, website: null, openDays: null };

  it("are fixed in the app, not on Google: the task opens the editor and has no 'I've done this'", () => {
    const model = buildHomeScoreModel(buildStoredScan(missing, null), NOW);
    for (const id of ["phone", "website", "hours"]) {
      expect(model.tasks.find((t) => t.id === id)).toMatchObject({
        fixKind: "edit_contact",
        href: "/tools/business#contact-on-google",
        external: false,
      });
    }
  });

  it("does the same for a scan stored before the change, which still says edit_on_google", () => {
    const scan = buildStoredScan(missing, null);
    const old = { ...scan, results: scan.results.map((r) => (r.id === "phone" ? { ...r, fixKind: "edit_on_google" as const } : r)) };
    const phone = buildHomeScoreModel(old as typeof scan, NOW).tasks.find((t) => t.id === "phone");
    expect(phone).toMatchObject({ fixKind: "edit_contact", external: false });
  });

  it("leaves the name-and-address style fixes on Google", () => {
    const model = buildHomeScoreModel(buildStoredScan({ ...missing, hasAddress: false }, null), NOW);
    expect(model.tasks.find((t) => t.id === "address")).toMatchObject({ fixKind: "edit_on_google", external: true });
  });
});

describe("turn-on-automation fixes open the Automation page at their own card", () => {
  it("sends replies to #review-rules and posts to #post-autopilot", () => {
    const off: ScanInputs = { ...listing, automation: { autoReplyHighStars: false, autoPosts: false } };
    const tasks = buildHomeScoreModel(buildStoredScan(off, null), NOW).tasks;
    expect(tasks.find((t) => t.id === "auto_replies")?.href).toBe("/automation#review-rules");
    expect(tasks.find((t) => t.id === "auto_posts")?.href).toBe("/automation#post-autopilot");
  });
});

describe("fixes that open the Business page land on the exact section", () => {
  it("every in-app fix that opens /tools/business names its section", () => {
    const sections = {
      add_services: "#business-services",
      attributes: "#google-attributes",
      categories: "#google-categories",
      edit_contact: "#contact-on-google",
    } as const;
    for (const [kind, anchor] of Object.entries(sections)) {
      expect(FIX_ACTIONS[kind as keyof typeof sections].href).toBe(`/tools/business${anchor}`);
    }
    // No in-app fix may send the owner to the top of the page and leave them to hunt.
    const bare = FIX_KINDS.filter((kind) => FIX_ACTIONS[kind].href === "/tools/business");
    expect(bare).toEqual([]);
  });
});

describe("FIX_ACTIONS", () => {
  it("covers every kind of fix, and sends what Google owns back to Google", () => {
    for (const kind of FIX_KINDS) expect(FIX_ACTIONS[kind]).toBeDefined();
    for (const kind of ["verify_on_google", "edit_on_google", "write_description"] as const) {
      expect(FIX_ACTIONS[kind].external).toBe(true);
    }
  });
});

describe("buildScoreTiles: the four numbers under the hero", () => {
  const base = {
    sentThisWeek: 3,
    customerActions: { current: 37, previous: 30 },
    unverified: false,
    automation: { autoReplyHighStars: true, autoPosts: false },
    reviews: { total: 12, averageRating: 4.833, replied: 12 },
  };

  it("counts real things, and each hint says exactly what it counts", () => {
    const tiles = buildScoreTiles(base);
    expect(tiles.map((t) => t.key)).toEqual(["week", "customers", "automation", "reviews"]);
    expect(tiles[0]).toMatchObject({ value: "3", hint: "sent to Google", href: "/tools/actions" });
    expect(tiles[1]).toMatchObject({ value: "37", hint: "+7 vs previous 28 days", href: "/tools/reports" });
    expect(tiles[2]).toMatchObject({ value: "50%", hint: "Replies on, posts off", href: "/automation" });
    expect(tiles[3]).toMatchObject({ value: "4.8", hint: "12 reviews, 100% replied", href: "/reviews" });
  });

  it("never shows a made-up number: dashes and honest hints when there is nothing to count", () => {
    const tiles = buildScoreTiles({
      sentThisWeek: 0,
      customerActions: null,
      unverified: true,
      automation: { autoReplyHighStars: false, autoPosts: false },
      reviews: { total: 0, averageRating: null, replied: 0 },
    });
    expect(tiles[0].hint).toBe("Nothing sent to Google yet");
    expect(tiles[1]).toMatchObject({ value: "—", hint: "Shows once you are verified" });
    expect(tiles[2]).toMatchObject({ value: "0%", hint: "Replies and posts off" });
    expect(tiles[3]).toMatchObject({ value: "—", hint: "No reviews yet" });
  });

  it("reads 100% only when both automations are on", () => {
    expect(buildScoreTiles({ ...base, automation: { autoReplyHighStars: true, autoPosts: true } })[2].value).toBe("100%");
    expect(buildScoreTiles({ ...base, automation: { autoReplyHighStars: false, autoPosts: true } })[2].hint).toBe("Posts on, replies off");
  });
});

describe("describeChange", () => {
  it("words the weekly movement plainly", () => {
    expect(describeChange({ delta: 3, sinceDays: 7 })).toBe("+3 this week");
    expect(describeChange({ delta: -2, sinceDays: 7 })).toBe("−2 this week");
    expect(describeChange({ delta: 0, sinceDays: 7 })).toBe("No change this week");
    expect(describeChange({ delta: 4, sinceDays: 2 })).toBe("+4 in 2 days");
    expect(describeChange({ delta: 1, sinceDays: 1 })).toBe("+1 in 1 day");
    expect(describeChange(null)).toBeNull();
  });
});
