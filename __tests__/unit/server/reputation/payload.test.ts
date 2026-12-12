import {
  parseReplyValue,
  reviewReplyPayloadSchema,
  REVIEW_REPLY_MAX,
} from "@/server/reputation/payload";

describe("review reply payload", () => {
  it("accepts an agent draft and rejects an empty reply", () => {
    expect(
      reviewReplyPayloadSchema.parse({
        reviewName: "accounts/1/locations/2/reviews/3",
        reviewId: "3",
        starRating: 5,
        reviewComment: "Great",
        reviewerDisplayName: "Asha",
        reply: "Thank you!",
        proposedBy: "agent",
      }).proposedBy
    ).toBe("agent");

    expect(parseReplyValue("   ").ok).toBe(false);
    expect(parseReplyValue("Thanks for visiting.").ok).toBe(true);
    expect(parseReplyValue("x".repeat(REVIEW_REPLY_MAX + 1)).ok).toBe(false);
  });
});
