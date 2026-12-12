import {
  formatReviewReplySlaLine,
  formatReviewsSyncPlanLine,
  type ReviewReplySlaSnapshot,
  type ReviewsSyncPlan,
} from "@/server/reputation/copy";
import {
  isReviewsSyncDue,
  reviewsSyncBucket,
  REVIEWS_SYNC_INTERVAL_MS,
} from "@/server/reputation/schedule-policy";
import {
  googleWriteReviewUrl,
  reviewRequestPublicUrl,
} from "@/server/reputation/url-helpers";

describe("reviews sync schedule", () => {
  it("buckets time into stable windows for idempotency keys", () => {
    const windowMs = REVIEWS_SYNC_INTERVAL_MS;
    const t0 = windowMs * 10;
    expect(reviewsSyncBucket(t0, windowMs)).toBe("10");
    expect(reviewsSyncBucket(t0 + windowMs - 1, windowMs)).toBe("10");
    expect(reviewsSyncBucket(t0 + windowMs, windowMs)).toBe("11");
  });

  it("marks sync due when never run or older than the interval", () => {
    const now = new Date("2026-11-13T12:00:00Z");
    expect(isReviewsSyncDue(null, now)).toBe(true);
    expect(
      isReviewsSyncDue(new Date("2026-11-13T11:00:00Z"), now)
    ).toBe(true);
    expect(
      isReviewsSyncDue(new Date("2026-11-13T11:30:00Z"), now)
    ).toBe(false);
  });
});

describe("planned + sla copy", () => {
  it("formats planned next-check lines honestly", () => {
    const disconnected: ReviewsSyncPlan = {
      connected: false,
      lastReviewsSyncAt: null,
      minutesUntilNext: null,
    };
    expect(formatReviewsSyncPlanLine(disconnected)).toMatch(/Connect Google/);

    expect(
      formatReviewsSyncPlanLine({
        connected: true,
        lastReviewsSyncAt: null,
        minutesUntilNext: 0,
      })
    ).toMatch(/due/);

    expect(
      formatReviewsSyncPlanLine({
        connected: true,
        lastReviewsSyncAt: new Date(),
        minutesUntilNext: 12,
      })
    ).toMatch(/~12m/);
  });

  it("formats unanswered reply SLA without Google guarantees", () => {
    expect(
      formatReviewReplySlaLine({
        awaitingCount: 0,
        oldestAwaitingAgeMinutes: null,
      })
    ).toBeNull();

    const sla: ReviewReplySlaSnapshot = {
      awaitingCount: 2,
      oldestAwaitingAgeMinutes: 90,
    };
    expect(formatReviewReplySlaLine(sla)).toBe("2 replies waiting · oldest 1h");
  });
});

describe("review request URLs", () => {
  it("builds a Google write-a-review URL from placeId", () => {
    expect(googleWriteReviewUrl("ChIJ_abc")).toBe(
      "https://search.google.com/local/writereview?placeid=ChIJ_abc"
    );
    expect(() => googleWriteReviewUrl("  ")).toThrow(/placeId/);
  });

  it("builds the public short link from AUTH_URL", () => {
    expect(
      reviewRequestPublicUrl("tok123", {
        AUTH_URL: "https://app.example.com/",
      } as unknown as NodeJS.ProcessEnv)
    ).toBe("https://app.example.com/r/tok123");
  });
});
