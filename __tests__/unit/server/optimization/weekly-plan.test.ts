import {
  buildWeeklyPlan,
  recordWeek,
  WEEKS_KEPT,
  weekStartOf,
  weeksInARow,
  WEEKLY_COVERED_RULES,
  type WeeklyPlanInput,
} from "@/server/optimization/weekly-plan";
import { scoreListing } from "@/server/optimization/rules";

const IST = "Asia/Kolkata";

describe("the 'Post an update' habit: what counts, and what it says", () => {
  const input = (over: Partial<WeeklyPlanInput> = {}): WeeklyPlanInput => ({
    locked: false,
    unansweredOverTwoDays: 0,
    repliesWaitingForOwner: 0,
    reviewLinkOpenedThisWeek: false,
    newReviewsThisWeek: 0,
    photoThisWeek: false,
    postThisWeek: false,
    gains: { post_fresh: 4 },
    ...over,
  });
  const post = (over: Partial<WeeklyPlanInput> = {}) => {
    const item = buildWeeklyPlan(input(over)).items.find((i) => i.key === "post");
    if (!item) throw new Error("no post item");
    return item;
  };

  it("is not done with nothing posted, scheduled or waiting, and offers to write one", () => {
    expect(post()).toMatchObject({ done: false, points: 4, label: "Write a post", href: "/tools/posts" });
  });

  it("is done once a post went out this week", () => {
    expect(post({ postThisWeek: true })).toMatchObject({ done: true, points: 0, detail: "You posted this week." });
  });

  it("is done when a post the owner APPROVED is scheduled for this week, and says it is scheduled", () => {
    expect(post({ postScheduledThisWeek: true })).toMatchObject({
      done: true,
      points: 0,
      detail: "A post you approved is scheduled for this week.",
    });
  });

  it("is NOT done when posts only wait for the owner's OK (nothing is live), and sends them to review", () => {
    expect(post({ postsWaitingForOwner: 2 })).toMatchObject({
      done: false,
      points: 4,
      label: "Review posts",
      href: "/tools/ready",
      detail: "2 posts are ready for your OK. A post goes live only after you approve it.",
    });
    expect(post({ postsWaitingForOwner: 1 }).detail).toContain("1 post is ready for your OK");
  });

  it("a scheduled or sent post wins over one that is waiting", () => {
    expect(post({ postsWaitingForOwner: 1, postScheduledThisWeek: true }).done).toBe(true);
    expect(post({ postsWaitingForOwner: 1, postThisWeek: true }).label).toBe("Write a post");
  });

  it("counts toward the week: three habits plus a scheduled post is on track", () => {
    const plan = buildWeeklyPlan(input({ photoThisWeek: true, newReviewsThisWeek: 1, postScheduledThisWeek: true }));
    expect(plan.done).toBe(4);
    expect(plan.onTrack).toBe(true);
  });
});

describe("weekStartOf: the week is Monday 00:00 in the business's time zone", () => {
  it("puts Sunday 23:30 IST in the week that began the Monday before", () => {
    // 23:30 IST on Sunday 22 Nov 2026 is 18:00 UTC.
    const { start, key } = weekStartOf(new Date("2026-11-22T18:00:00Z"), IST);
    expect(key).toBe("2026-11-16");
    expect(start.toISOString()).toBe("2026-11-15T18:30:00.000Z");
  });

  it("starts a new week at Monday 00:30 IST", () => {
    // 00:30 IST on Monday 23 Nov is 19:00 UTC on Sunday 22 Nov: a different UTC day AND a different IST week.
    const { start, key } = weekStartOf(new Date("2026-11-22T19:00:00Z"), IST);
    expect(key).toBe("2026-11-23");
    expect(start.toISOString()).toBe("2026-11-22T18:30:00.000Z");
  });

  it("is the same instant for the whole week, and the last second before Monday still belongs to the old week", () => {
    const wednesday = weekStartOf(new Date("2026-11-25T09:00:00Z"), IST);
    const sunday = weekStartOf(new Date("2026-11-29T18:29:59Z"), IST);
    expect(wednesday.key).toBe("2026-11-23");
    expect(sunday.key).toBe("2026-11-23");
    expect(weekStartOf(new Date("2026-11-29T18:30:00Z"), IST).key).toBe("2026-11-30");
  });

  it("uses the zone, not UTC: the same instant is a different week elsewhere", () => {
    const instant = new Date("2026-11-22T20:00:00Z"); // Sunday in UTC, Monday 01:30 in IST
    expect(weekStartOf(instant, "UTC").key).toBe("2026-11-16");
    expect(weekStartOf(instant, IST).key).toBe("2026-11-23");
  });

  it("lands on local midnight across a daylight-saving change", () => {
    // New York moved to summer time on Sunday 8 March 2026 (02:00 local).
    const after = weekStartOf(new Date("2026-03-11T15:00:00Z"), "America/New_York");
    expect(after.key).toBe("2026-03-09");
    expect(after.start.toISOString()).toBe("2026-03-09T04:00:00.000Z"); // 00:00 EDT
    const before = weekStartOf(new Date("2026-03-08T17:00:00Z"), "America/New_York");
    expect(before.key).toBe("2026-03-02");
    expect(before.start.toISOString()).toBe("2026-03-02T05:00:00.000Z"); // 00:00 EST
  });
});

const base: WeeklyPlanInput = {
  locked: false,
  unansweredOverTwoDays: 0,
  repliesWaitingForOwner: 0,
  reviewLinkOpenedThisWeek: false,
  newReviewsThisWeek: 0,
  photoThisWeek: false,
  postThisWeek: false,
  gains: { post_fresh: 4, photo_fresh: 4, review_replies: 10, review_stale: 4 },
};

describe("buildWeeklyPlan: four habits from real data", () => {
  it("has four habits, counted done only from what we can see", () => {
    const plan = buildWeeklyPlan(base);
    expect(plan.state).toBe("active");
    expect(plan.items.map((i) => i.key)).toEqual(["replies", "review", "photo", "post"]);
    // Replies are up to date (nothing waiting); the other three are not done yet.
    expect(plan.items.map((i) => i.done)).toEqual([true, false, false, false]);
    expect(plan.done).toBe(1);
    expect(plan.total).toBe(4);
    expect(plan.onTrack).toBe(false);
  });

  it("is on track at 3 of 4, and complete at 4", () => {
    const three = buildWeeklyPlan({ ...base, photoThisWeek: true, postThisWeek: true });
    expect(three.done).toBe(3);
    expect(three.onTrack).toBe(true);
    const four = buildWeeklyPlan({ ...base, photoThisWeek: true, postThisWeek: true, newReviewsThisWeek: 1 });
    expect(four.done).toBe(4);
  });

  it("replies are not done while a review has waited over 2 days, and say how many drafts need the owner", () => {
    const plan = buildWeeklyPlan({ ...base, unansweredOverTwoDays: 2, repliesWaitingForOwner: 1 });
    const replies = plan.items[0];
    expect(replies.done).toBe(false);
    expect(replies.detail).toBe("2 reviews have waited over 2 days; 1 draft needs your OK.");
    expect(replies.label).toBe("Review replies");
    expect(replies.points).toBe(14);
  });

  it("words the review habit as what we can see: a new review, or the link being opened (not 'a customer was asked')", () => {
    expect(buildWeeklyPlan({ ...base, newReviewsThisWeek: 2 }).items[1].detail).toBe("You got 2 new reviews this week.");
    const opened = buildWeeklyPlan({ ...base, reviewLinkOpenedThisWeek: true }).items[1];
    expect(opened.done).toBe(true);
    expect(opened.detail).toBe("Your review link was opened this week.");
    expect(opened.points).toBe(0);
  });

  it("shows the score points only on a habit that is not done and that moves the score", () => {
    const plan = buildWeeklyPlan(base);
    expect(plan.items.find((i) => i.key === "photo")?.points).toBe(4);
    expect(plan.items.find((i) => i.key === "post")?.points).toBe(4);
    const done = buildWeeklyPlan({ ...base, photoThisWeek: true, postThisWeek: true });
    expect(done.items.find((i) => i.key === "post")?.points).toBe(0);
  });

  it("is locked, with no habits at all, while the listing is not verified", () => {
    const plan = buildWeeklyPlan({ ...base, locked: true });
    expect(plan).toMatchObject({ state: "locked", items: [], done: 0, onTrack: false });
  });
});

describe("recordWeek and weeksInARow", () => {
  it("keeps the BEST count of a week, so a late-week problem cannot undo an on-track week", () => {
    let weeks = recordWeek([], "2026-11-16", 3);
    weeks = recordWeek(weeks, "2026-11-16", 2);
    expect(weeks).toEqual([{ start: "2026-11-16", done: 3 }]);
    expect(recordWeek(weeks, "2026-11-16", 4)).toEqual([{ start: "2026-11-16", done: 4 }]);
  });

  it("keeps weeks oldest first and caps the history", () => {
    let weeks = recordWeek([], "2026-01-05", 3);
    for (let i = 1; i <= WEEKS_KEPT + 3; i += 1) {
      weeks = recordWeek(weeks, new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10), 3);
    }
    expect(weeks).toHaveLength(WEEKS_KEPT);
    expect([...weeks].sort((a, b) => a.start.localeCompare(b.start))).toEqual(weeks);
  });

  const week = (start: string, done: number) => ({ start, done });

  it("counts consecutive on-track weeks, and the week in progress only once it is on track", () => {
    const history = [week("2026-11-02", 3), week("2026-11-09", 4), week("2026-11-16", 3), week("2026-11-23", 1)];
    // This week (23 Nov) has only 1 done: it is in progress, not a miss.
    expect(weeksInARow(history, "2026-11-23")).toBe(3);
    expect(weeksInARow([...history.slice(0, 3), week("2026-11-23", 3)], "2026-11-23")).toBe(4);
  });

  it("forgives one missed week but not two in a row", () => {
    expect(weeksInARow([week("2026-11-02", 4), week("2026-11-09", 0), week("2026-11-16", 3)], "2026-11-23")).toBe(2);
    expect(weeksInARow([week("2026-10-26", 4), week("2026-11-02", 4), week("2026-11-09", 0), week("2026-11-16", 1)], "2026-11-23")).toBe(0);
  });

  it("starts at zero with no history", () => {
    expect(weeksInARow([], "2026-11-23")).toBe(0);
  });
});

describe("the weekly habits and the score's fixes never repeat a job", () => {
  it("hides exactly the checks the habits already cover from 'other fixes'", () => {
    expect([...WEEKLY_COVERED_RULES].sort()).toEqual(
      ["photo_fresh", "post_fresh", "post_volume", "review_recent", "review_replies", "review_stale"].sort()
    );
    // Every covered id is a real score check, so a rename cannot silently un-hide a duplicate.
    const ids = scoreListing({
      now: new Date(),
      verification: "verified",
      businessType: "STOREFRONT",
      phone: "1",
      website: "https://a.example",
      hasAddress: true,
      description: "x",
      categoryWords: [],
      locality: null,
      hasPrimaryCategory: true,
      additionalCategories: 0,
      serviceCount: 0,
      attributeCount: null,
      openDays: null,
      photos: null,
      posts: null,
      reviews: null,
      automation: null,
      customerActions: null,
    }).results.map((r) => r.id);
    for (const covered of WEEKLY_COVERED_RULES) expect(ids).toContain(covered);
  });
});
