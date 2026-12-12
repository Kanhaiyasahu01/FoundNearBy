/**
 * @jest-environment node
 */
import {
  expandPostSchedule,
  parsePostRepeat,
  POST_SERIES_MAX,
  validatePostSeriesWindow,
} from "@/server/posts/recurrence";

describe("parsePostRepeat", () => {
  it("accepts known values and defaults to none", () => {
    expect(parsePostRepeat("weekly")).toBe("weekly");
    expect(parsePostRepeat("daily")).toBe("none");
    expect(parsePostRepeat(null)).toBe("none");
  });
});

describe("expandPostSchedule", () => {
  const first = new Date("2026-11-20T10:00:00.000Z");

  it("returns the single date when not repeating", () => {
    expect(expandPostSchedule(first, "none", 5)).toEqual([first]);
  });

  it("steps weekly and biweekly from the first date", () => {
    const weekly = expandPostSchedule(first, "weekly", 3).map((d) =>
      d.toISOString()
    );
    expect(weekly).toEqual([
      "2026-11-20T10:00:00.000Z",
      "2026-11-27T10:00:00.000Z",
      "2026-12-04T10:00:00.000Z",
    ]);
    const biweekly = expandPostSchedule(first, "biweekly", 2);
    expect(biweekly[1]?.toISOString()).toBe("2026-12-04T10:00:00.000Z");
  });

  it("clamps monthly to month end without drifting", () => {
    const jan31 = new Date("2027-01-31T09:00:00.000Z");
    const monthly = expandPostSchedule(jan31, "monthly", 3).map((d) =>
      d.toISOString()
    );
    expect(monthly).toEqual([
      "2027-01-31T09:00:00.000Z",
      "2027-02-28T09:00:00.000Z",
      "2027-03-31T09:00:00.000Z",
    ]);
  });

  it("caps occurrences and floors at one", () => {
    expect(expandPostSchedule(first, "weekly", 99)).toHaveLength(
      POST_SERIES_MAX
    );
    expect(expandPostSchedule(first, "weekly", 0)).toHaveLength(1);
  });
});

describe("validatePostSeriesWindow", () => {
  const now = new Date("2026-11-16T00:00:00.000Z");

  it("accepts a series inside the window", () => {
    const dates = expandPostSchedule(
      new Date("2026-11-20T10:00:00.000Z"),
      "weekly",
      4
    );
    expect(validatePostSeriesWindow(dates, now)).toEqual({ ok: true });
  });

  it("rejects a series that runs past the window", () => {
    const dates = expandPostSchedule(
      new Date("2027-04-01T10:00:00.000Z"),
      "monthly",
      4
    );
    expect(validatePostSeriesWindow(dates, now).ok).toBe(false);
  });
});
