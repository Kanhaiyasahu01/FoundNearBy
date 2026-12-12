/**
 * @jest-environment node
 */
import { buildReviewSpotlight } from "@/server/posts/review-spotlight";

const base = {
  starRating: 5,
  comment: "Best biryani in town, super friendly staff.",
  reviewerName: "Priya Sharma",
};

describe("buildReviewSpotlight", () => {
  it("quotes the review word for word and credits the reviewer", () => {
    expect(buildReviewSpotlight(base)).toEqual({
      ok: true,
      summary:
        "“Best biryani in town, super friendly staff.”\n\n— Priya Sharma, 5★ Google review",
    });
  });

  it("accepts 4 stars and falls back to 'A customer' without a name", () => {
    const r = buildReviewSpotlight({ ...base, starRating: 4, reviewerName: null });
    expect(r.ok && r.summary).toContain("— A customer, 4★");
  });

  it.each([3, 1, null])("refuses a %s star review", (stars) => {
    expect(buildReviewSpotlight({ ...base, starRating: stars }).ok).toBe(false);
  });

  it("refuses a rating-only review", () => {
    expect(buildReviewSpotlight({ ...base, comment: "   " }).ok).toBe(false);
    expect(buildReviewSpotlight({ ...base, comment: null }).ok).toBe(false);
  });

  it("refuses a review too long to quote whole instead of shortening it", () => {
    const r = buildReviewSpotlight({ ...base, comment: "great ".repeat(100) });
    expect(r.ok).toBe(false);
  });

  it("keeps only the translation of a machine-translated review", () => {
    const r = buildReviewSpotlight({
      ...base,
      comment: "(Translated by Google) Lovely food\n\n(Original)\nBahut accha khana",
    });
    expect(r.ok && r.summary).toContain("“Lovely food”");
    expect(r.ok && r.summary).not.toContain("Bahut");
  });

  it("collapses whitespace but never rewrites words", () => {
    const r = buildReviewSpotlight({ ...base, comment: "Great   place\n\nloved it" });
    expect(r.ok && r.summary).toContain("“Great place loved it”");
  });
});
