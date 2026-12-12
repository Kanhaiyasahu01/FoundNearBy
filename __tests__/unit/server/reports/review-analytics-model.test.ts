/**
 * @jest-environment node
 */
import {
  buildReviewAnalytics,
  formatReplyDuration,
  median,
  type ReviewAnalyticsInput,
} from "@/server/reports/review-analytics-model";

const base: ReviewAnalyticsInput = {
  byStar: [],
  prior: { average: null, count: 0 },
  repliedCount: 0,
  replyMinutes: [],
};

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("buildReviewAnalytics", () => {
  it("returns an honest zero state with no reviews", () => {
    const a = buildReviewAnalytics(base);
    expect(a).toMatchObject({
      total: 0,
      averageRating: null,
      ratingChange: null,
      repliedPercent: null,
      medianReplyMinutes: null,
      replySampleSize: 0,
    });
    expect(a.distribution.map((d) => d.star)).toEqual([5, 4, 3, 2, 1]);
  });

  it("averages rated reviews to one decimal and fills the distribution", () => {
    const a = buildReviewAnalytics({
      ...base,
      byStar: [
        { star: 5, count: 3 },
        { star: 4, count: 1 },
        { star: 1, count: 1 },
        { star: null, count: 2 }, // unrated: counted, not averaged
      ],
    });
    expect(a.total).toBe(7);
    expect(a.averageRating).toBe(4.0); // (15 + 4 + 1) / 5
    expect(a.distribution.find((d) => d.star === 5)?.count).toBe(3);
    expect(a.distribution.find((d) => d.star === 2)?.count).toBe(0);
  });

  it("flags test-backend data so it never reads as real Google", () => {
    const a = buildReviewAnalytics({
      ...base,
      byStar: [
        { star: 5, count: 1, isTestData: false },
        { star: 4, count: 1, isTestData: true },
      ],
    });
    expect(a.includesTestData).toBe(true);
    expect(buildReviewAnalytics(base).includesTestData).toBe(false);
  });

  it("reports the trend only when both windows have ratings", () => {
    const withPrior = buildReviewAnalytics({
      ...base,
      byStar: [{ star: 5, count: 2 }],
      prior: { average: 4.25, count: 4 },
    });
    expect(withPrior.ratingChange).toBe(0.7);

    const noPrior = buildReviewAnalytics({
      ...base,
      byStar: [{ star: 5, count: 2 }],
    });
    expect(noPrior.ratingChange).toBeNull();
  });

  it("computes reply share and median, dropping negative gaps", () => {
    const a = buildReviewAnalytics({
      ...base,
      byStar: [{ star: 5, count: 4 }],
      repliedCount: 3,
      replyMinutes: [10, 30, 120, -5],
    });
    expect(a.repliedPercent).toBe(75);
    expect(a.medianReplyMinutes).toBe(30);
    expect(a.replySampleSize).toBe(3);
  });
});

describe("formatReplyDuration", () => {
  it("scales from minutes to days", () => {
    expect(formatReplyDuration(0.2)).toBe("1 min");
    expect(formatReplyDuration(45)).toBe("45 min");
    expect(formatReplyDuration(180)).toBe("3 h");
    expect(formatReplyDuration(60 * 24 * 3)).toBe("3 days");
  });
});
