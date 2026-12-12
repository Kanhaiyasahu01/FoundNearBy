import {
  DRAFT_BRIEF_MAX_CHARS,
  DRAFT_POST_MAX_CHARS,
  normalizeDraftBrief,
  selectDraftPosts,
} from "@/server/posts/draft-model";

describe("selectDraftPosts", () => {
  it("keeps distinct posts in order, up to the requested count", () => {
    expect(
      selectDraftPosts(
        ["First idea for you.", "Second idea here.", "Third."],
        2,
        "general"
      )
    ).toEqual(["First idea for you.", "Second idea here."]);
  });

  it("drops blanks and over-long text instead of truncating it", () => {
    const tooLong = "a".repeat(DRAFT_POST_MAX_CHARS + 1);
    expect(selectDraftPosts(["  ", tooLong, "Fine post."], 3, "general")).toEqual([
      "Fine post.",
    ]);
  });

  it("drops near-duplicates so a series always varies", () => {
    expect(
      selectDraftPosts(
        ["Book your visit today!", "book your VISIT today", "Meet our team."],
        3,
        "general"
      )
    ).toEqual(["Book your visit today!", "Meet our team."]);
  });

  it("drops text the guardrails block", () => {
    const kept = selectDraftPosts(
      ["Use promo code DIWALI for 20% off today!", "Come and say hello."],
      2,
      "general"
    );
    expect(kept).toEqual(["Come and say hello."]);
  });

  it("applies the category pack: a healthcare cure claim is dropped", () => {
    const texts = ["Our tonic cures every cold, guaranteed!", "Fresh stock of first-aid kits."];
    expect(selectDraftPosts(texts, 2, "healthcare")).toEqual([
      "Fresh stock of first-aid kits.",
    ]);
    expect(selectDraftPosts(texts, 2, "general")).toHaveLength(2);
  });

  it("returns fewer than asked when too few survive (caller decides)", () => {
    expect(selectDraftPosts(["Only one.", "Only one."], 3, "general")).toEqual(["Only one."]);
  });
});

describe("normalizeDraftBrief", () => {
  it("collapses whitespace and bounds length", () => {
    expect(normalizeDraftBrief("  Diwali   \n sale ")).toBe("Diwali sale");
    expect(normalizeDraftBrief("x".repeat(1000))).toHaveLength(
      DRAFT_BRIEF_MAX_CHARS
    );
  });

  it("treats empty or non-text input as no idea", () => {
    expect(normalizeDraftBrief("   ")).toBeNull();
    expect(normalizeDraftBrief(null)).toBeNull();
    expect(normalizeDraftBrief(new File([], "x"))).toBeNull();
  });
});
