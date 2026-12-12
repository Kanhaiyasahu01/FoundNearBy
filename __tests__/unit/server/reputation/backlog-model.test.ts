import { BACKLOG_PER_DAY, isBacklog, planReviewDrafts } from "@/server/reputation/backlog-model";

const now = new Date("2026-11-24T10:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const review = (reviewId: string, createTime: string | null) => ({ reviewId, createTime });

describe("isBacklog: an old review is not urgent", () => {
  it("is true after a week, false within it, and false with no usable date", () => {
    expect(isBacklog(daysAgo(8), now)).toBe(true);
    expect(isBacklog(daysAgo(6), now)).toBe(false);
    expect(isBacklog(null, now)).toBe(false);
    expect(isBacklog("not a date", now)).toBe(false);
  });
});

describe("planReviewDrafts: a long backlog is answered a few a day", () => {
  it("drafts every new review, newest first, and only the day's quota of old ones, newest first", () => {
    const reviews = [review("old-a", daysAgo(30)), review("new-a", daysAgo(1)), review("old-b", daysAgo(10)), review("old-c", daysAgo(20)), review("old-d", daysAgo(40)), review("new-b", daysAgo(0.5))];
    const plan = planReviewDrafts({ reviews, backlogToday: 0, now });
    expect(plan.draft.map((r) => r.reviewId)).toEqual(["new-b", "new-a", "old-b", "old-c", "old-a"]);
    expect(plan.waiting).toBe(1);
  });

  it("counts what was already drafted today against the quota, and never goes below zero", () => {
    const reviews = [review("old-a", daysAgo(10)), review("old-b", daysAgo(11))];
    expect(planReviewDrafts({ reviews, backlogToday: BACKLOG_PER_DAY - 1, now }).draft.map((r) => r.reviewId)).toEqual(["old-a"]);
    const full = planReviewDrafts({ reviews, backlogToday: BACKLOG_PER_DAY + 4, now });
    expect(full.draft).toEqual([]);
    expect(full.waiting).toBe(2);
  });

  it("never holds back a new review, however many old ones there are", () => {
    const reviews = [review("new", daysAgo(0)), ...Array.from({ length: 20 }, (_, i) => review(`old-${i}`, daysAgo(10 + i)))];
    const plan = planReviewDrafts({ reviews, backlogToday: BACKLOG_PER_DAY, now });
    expect(plan.draft.map((r) => r.reviewId)).toEqual(["new"]);
    expect(plan.waiting).toBe(20);
  });
});
