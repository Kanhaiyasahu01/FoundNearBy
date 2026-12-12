import { defaultPerformanceRange } from "@/server/gbp-insights/access";

describe("defaultPerformanceRange", () => {
  it("covers 28 days ending yesterday UTC", () => {
    const range = defaultPerformanceRange(
      new Date(Date.UTC(2026, 10, 13, 15, 0, 0))
    );
    expect(range.endDate).toEqual({ year: 2026, month: 11, day: 12 });
    expect(range.startDate).toEqual({ year: 2026, month: 10, day: 16 });
  });

  it("covers 7 whole days ending yesterday for the Last 7 days report", () => {
    const range = defaultPerformanceRange(new Date(Date.UTC(2026, 10, 13, 15, 0, 0)), 7);
    expect(range.endDate).toEqual({ year: 2026, month: 11, day: 12 });
    expect(range.startDate).toEqual({ year: 2026, month: 11, day: 6 });
  });
});
