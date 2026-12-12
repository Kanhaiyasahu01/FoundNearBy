/**
 * @jest-environment node
 */
import type { GbpReview } from "@/server/channels/gbp/types";
import {
  diffReviewSnapshots,
  toReviewSnapshot,
  type ReviewSnapshot,
} from "@/server/reputation/review-snapshot";

function review(over: Partial<GbpReview> = {}): GbpReview {
  return {
    name: "accounts/1/locations/2/reviews/r1",
    reviewId: "r1",
    starRating: 5,
    comment: "Great",
    reviewerDisplayName: "Asha",
    createTime: "2026-11-10T10:00:00.000Z",
    updateTime: "2026-11-10T10:00:00.000Z",
    replyComment: null,
    replyUpdateTime: null,
    ...over,
  };
}

describe("toReviewSnapshot", () => {
  it("maps a review and keeps the reply time only when there is a reply", () => {
    const withReply = toReviewSnapshot(
      review({
        replyComment: "Thanks!",
        replyUpdateTime: "2026-11-10T10:30:00.000Z",
      })
    );
    expect(withReply?.repliedAt?.toISOString()).toBe("2026-11-10T10:30:00.000Z");

    const noReply = toReviewSnapshot(
      review({ replyComment: null, replyUpdateTime: "2026-11-10T10:30:00.000Z" })
    );
    expect(noReply?.repliedAt).toBeNull();
  });

  it("skips reviews without a readable create time", () => {
    expect(toReviewSnapshot(review({ createTime: null }))).toBeNull();
    expect(toReviewSnapshot(review({ createTime: "not a date" }))).toBeNull();
  });
});

describe("diffReviewSnapshots", () => {
  const snap = (over: Partial<ReviewSnapshot> = {}): ReviewSnapshot => ({
    ...(toReviewSnapshot(review()) as ReviewSnapshot),
    ...over,
  });

  it("creates unknown reviews and ignores unchanged ones", () => {
    const existing = new Map([["r1", snap()]]);
    const { toCreate, toUpdate } = diffReviewSnapshots(existing, [
      snap(),
      snap({ reviewId: "r2", reviewName: "x/r2" }),
    ]);
    expect(toCreate.map((s) => s.reviewId)).toEqual(["r2"]);
    expect(toUpdate).toHaveLength(0);
  });

  it("updates a review when a reply appears or the rating changes", () => {
    const existing = new Map([["r1", snap()]]);
    const replied = snap({
      replyComment: "Thanks",
      repliedAt: new Date("2026-11-10T11:00:00.000Z"),
    });
    expect(diffReviewSnapshots(existing, [replied]).toUpdate).toHaveLength(1);
    expect(
      diffReviewSnapshots(existing, [snap({ starRating: 3 })]).toUpdate
    ).toHaveLength(1);
  });
});
