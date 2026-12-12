import { previousPerformanceRange } from "@/server/gbp-insights/access";
import { describeMetricChange } from "@/server/gbp-insights/change";

describe("describeMetricChange", () => {
  it("shows plain differences, never a percentage, so one call is not '+100%'", () => {
    expect(describeMetricChange(2, 1)).toEqual({ direction: "up", text: "+1 vs previous 28 days" });
    expect(describeMetricChange(33, 40)).toEqual({ direction: "down", text: "−7 vs previous 28 days" });
    expect(describeMetricChange(5, 5)).toEqual({ direction: "same", text: "Same as previous 28 days" });
  });

  it("shows nothing when there is no earlier period to compare with", () => {
    expect(describeMetricChange(5, null)).toBeNull();
  });
});

describe("previousPerformanceRange", () => {
  it("is the 28 days right before the range, with no gap and no overlap", () => {
    const range = {
      startDate: { year: 2026, month: 11, day: 2 },
      endDate: { year: 2026, month: 11, day: 29 },
    };
    expect(previousPerformanceRange(range)).toEqual({
      startDate: { year: 2026, month: 10, day: 5 },
      endDate: { year: 2026, month: 11, day: 1 },
    });
  });

  it("is the 7 days right before a 7-day range", () => {
    const range = {
      startDate: { year: 2026, month: 11, day: 20 },
      endDate: { year: 2026, month: 11, day: 26 },
    };
    expect(previousPerformanceRange(range)).toEqual({
      startDate: { year: 2026, month: 11, day: 13 },
      endDate: { year: 2026, month: 11, day: 19 },
    });
  });

  it("crosses a year boundary", () => {
    const range = {
      startDate: { year: 2026, month: 1, day: 10 },
      endDate: { year: 2026, month: 2, day: 6 },
    };
    expect(previousPerformanceRange(range)).toEqual({
      startDate: { year: 2025, month: 12, day: 13 },
      endDate: { year: 2026, month: 1, day: 9 },
    });
  });
});
