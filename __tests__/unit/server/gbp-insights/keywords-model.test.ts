import {
  KEYWORDS_SHOWN,
  defaultKeywordRange,
  keywordRangeLabel,
  topKeywords,
} from "@/server/gbp-insights/keywords-model";

const exact = (keyword: string, count: number) => ({ keyword, count, belowThreshold: null });
const ceiling = (keyword: string, belowThreshold: number) => ({ keyword, count: null, belowThreshold });

describe("defaultKeywordRange: the last three complete months", () => {
  it("ends the month before this one and spans three months", () => {
    expect(defaultKeywordRange(new Date("2026-11-25T10:00:00Z"))).toEqual({
      startMonth: { year: 2026, month: 8 },
      endMonth: { year: 2026, month: 10 },
    });
  });

  it("crosses a year end", () => {
    expect(defaultKeywordRange(new Date("2027-01-10T10:00:00Z"))).toEqual({
      startMonth: { year: 2026, month: 10 },
      endMonth: { year: 2026, month: 12 },
    });
    expect(defaultKeywordRange(new Date("2027-02-01T00:00:00Z"))).toEqual({
      startMonth: { year: 2026, month: 11 },
      endMonth: { year: 2027, month: 1 },
    });
  });

  it("labels the range in plain words", () => {
    expect(keywordRangeLabel(defaultKeywordRange(new Date("2026-11-25T10:00:00Z")))).toBe("Aug to Oct 2026");
    expect(keywordRangeLabel(defaultKeywordRange(new Date("2027-02-01T00:00:00Z")))).toBe("Nov 2026 to Jan 2027");
  });
});

describe("topKeywords: what the card shows", () => {
  it("lists exact counts first, biggest first, then the 'fewer than' phrases with the larger ceiling first", () => {
    const rows = topKeywords([
      ceiling("chemist near me", 15),
      exact("medical store", 120),
      exact("pharmacy", 480),
      ceiling("24 hour chemist", 40),
    ]);
    expect(rows.map((r) => r.keyword)).toEqual(["pharmacy", "medical store", "24 hour chemist", "chemist near me"]);
    expect(rows[0].label).toBe("480 people");
    expect(rows[2].label).toBe("fewer than 40 people");
  });

  it("sizes each bar against the biggest exact count, and gives a ceiling no bar", () => {
    const rows = topKeywords([exact("a", 200), exact("b", 100), exact("c", 1), ceiling("d", 15)]);
    expect(rows.map((r) => r.barPercent)).toEqual([100, 50, 4, 0]);
  });

  it("says one person, not one people", () => {
    expect(topKeywords([exact("rare phrase", 1)])[0].label).toBe("1 person");
  });

  it("merges the same phrase seen twice, lower-cases it, drops empty ones and keeps to the limit", () => {
    const rows = topKeywords([exact("Pharmacy ", 10), exact("pharmacy", 5), exact("  ", 99)]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ keyword: "pharmacy", count: 15 });

    const many = Array.from({ length: 40 }, (_, i) => exact(`phrase ${i}`, 100 - i));
    expect(topKeywords(many)).toHaveLength(KEYWORDS_SHOWN);
    expect(topKeywords(many, 3)).toHaveLength(3);
  });

  it("returns nothing for nothing", () => {
    expect(topKeywords([])).toEqual([]);
  });
});
