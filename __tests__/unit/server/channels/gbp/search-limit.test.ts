import {
  allowCategorySearch,
  CATEGORY_SEARCHES_PER_WINDOW,
  CATEGORY_SEARCH_WINDOW_MS,
  resetCategorySearchLimit,
} from "@/server/channels/gbp/search-limit";

beforeEach(() => resetCategorySearchLimit());

describe("allowCategorySearch", () => {
  it("allows a burst up to the limit, then refuses", () => {
    for (let i = 0; i < CATEGORY_SEARCHES_PER_WINDOW; i += 1) {
      expect(allowCategorySearch("biz_1", 1_000)).toBe(true);
    }
    expect(allowCategorySearch("biz_1", 1_000)).toBe(false);
  });

  it("is per business: one business running out does not block another", () => {
    for (let i = 0; i < CATEGORY_SEARCHES_PER_WINDOW; i += 1) allowCategorySearch("biz_1", 1_000);
    expect(allowCategorySearch("biz_1", 1_000)).toBe(false);
    expect(allowCategorySearch("biz_2", 1_000)).toBe(true);
  });

  it("allows searching again once the window has passed", () => {
    for (let i = 0; i < CATEGORY_SEARCHES_PER_WINDOW; i += 1) allowCategorySearch("biz_1", 1_000);
    expect(allowCategorySearch("biz_1", 1_000 + CATEGORY_SEARCH_WINDOW_MS)).toBe(true);
  });
});
