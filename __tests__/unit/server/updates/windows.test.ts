import { monthlyWindow, monthlyWindowFor, weeklyWindow, windowDays } from "@/server/updates/windows";

const IST = "Asia/Kolkata";

describe("monthlyWindowFor: one named month, for opening a past report", () => {
  it("covers exactly that month, with its label, key and the month before it", () => {
    const w = monthlyWindowFor(2026, 9, IST);
    expect(w).toMatchObject({ kind: "monthly", label: "September 2026", key: "2026-09" });
    expect(w.firstDay).toEqual({ year: 2026, month: 9, day: 1 });
    expect(w.lastDay).toEqual({ year: 2026, month: 9, day: 30 });
    expect(w.previousFirstDay).toEqual({ year: 2026, month: 8, day: 1 });
    expect(w.previousLastDay).toEqual({ year: 2026, month: 8, day: 31 });
    expect(windowDays(w)).toBe(30);
  });

  it("handles December, the year change and February", () => {
    expect(monthlyWindowFor(2026, 12, IST)).toMatchObject({ label: "December 2026", key: "2026-12" });
    expect(monthlyWindowFor(2026, 12, IST).lastDay).toEqual({ year: 2026, month: 12, day: 31 });
    expect(monthlyWindowFor(2027, 1, IST).previousFirstDay).toEqual({ year: 2026, month: 12, day: 1 });
    expect(windowDays(monthlyWindowFor(2027, 2, IST))).toBe(28);
    expect(windowDays(monthlyWindowFor(2028, 2, IST))).toBe(29);
  });

  it("is the same window the automatic one gives when the month is the last complete one", () => {
    const automatic = monthlyWindow(new Date("2026-11-30T12:00:00Z"), IST);
    expect(monthlyWindowFor(2026, 10, IST)).toEqual(automatic);
  });

  it("starts and ends at midnight in the business's own time zone, whatever the zone", () => {
    const india = monthlyWindowFor(2026, 3, IST);
    expect(india.start.toISOString()).toBe("2026-02-28T18:30:00.000Z");
    const newYork = monthlyWindowFor(2026, 3, "America/New_York");
    expect(newYork.start.toISOString()).toBe("2026-03-01T05:00:00.000Z");
    expect(newYork.end.toISOString()).toBe("2026-04-01T04:00:00.000Z"); // the clocks went forward on 8 March
  });
});

describe("weeklyWindow: the last complete Monday-to-Sunday week", () => {
  it("covers the week before the current one, with its label, key and comparison week", () => {
    // Wednesday 25 November 2026 in India.
    const w = weeklyWindow(new Date("2026-11-25T10:00:00Z"), IST);
    expect(w.kind).toBe("weekly");
    expect(w.label).toBe("16 to 22 Nov 2026");
    expect(w.key).toBe("2026-11-16");
    expect(w.firstDay).toEqual({ year: 2026, month: 11, day: 16 });
    expect(w.lastDay).toEqual({ year: 2026, month: 11, day: 22 });
    expect(w.previousFirstDay).toEqual({ year: 2026, month: 11, day: 9 });
    expect(w.previousLastDay).toEqual({ year: 2026, month: 11, day: 15 });
    // Local midnight in India is 18:30 UTC the day before.
    expect(w.start.toISOString()).toBe("2026-11-15T18:30:00.000Z");
    expect(w.end.toISOString()).toBe("2026-11-22T18:30:00.000Z");
    expect(windowDays(w)).toBe(7);
  });

  it("switches at local Monday midnight, not at UTC midnight", () => {
    // Sunday 23:30 in India is still the old week; Monday 00:30 starts the next.
    expect(weeklyWindow(new Date("2026-11-22T18:00:00Z"), IST).key).toBe("2026-11-09");
    expect(weeklyWindow(new Date("2026-11-22T19:00:00Z"), IST).key).toBe("2026-11-16");
  });

  it("labels a week across a month end and across a year end", () => {
    expect(weeklyWindow(new Date("2026-11-03T10:00:00Z"), IST).label).toBe("26 Oct to 1 Nov 2026");
    const newYear = weeklyWindow(new Date("2027-01-05T10:00:00Z"), IST);
    expect(newYear.label).toBe("28 Dec 2026 to 3 Jan 2027");
    expect(newYear.key).toBe("2026-12-28");
  });

  it("keeps whole local days across a daylight-saving change", () => {
    // New York: clocks went back on 1 November 2026, so that week is an hour longer but still 7 local days.
    const w = weeklyWindow(new Date("2026-11-04T15:00:00Z"), "America/New_York");
    expect(w.label).toBe("26 Oct to 1 Nov 2026");
    expect(windowDays(w)).toBe(7);
    expect(w.start.toISOString()).toBe("2026-10-26T04:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-11-02T05:00:00.000Z");
  });
});

describe("monthlyWindow: the last complete calendar month", () => {
  it("covers the previous month and the one before it", () => {
    const w = monthlyWindow(new Date("2026-11-25T10:00:00Z"), IST);
    expect(w.kind).toBe("monthly");
    expect(w.label).toBe("October 2026");
    expect(w.key).toBe("2026-10");
    expect(w.firstDay).toEqual({ year: 2026, month: 10, day: 1 });
    expect(w.lastDay).toEqual({ year: 2026, month: 10, day: 31 });
    expect(w.previousFirstDay).toEqual({ year: 2026, month: 9, day: 1 });
    expect(w.previousLastDay).toEqual({ year: 2026, month: 9, day: 30 });
    expect(w.start.toISOString()).toBe("2026-09-30T18:30:00.000Z");
    expect(w.end.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(windowDays(w)).toBe(31);
  });

  it("reports December from January, and handles a short February", () => {
    const jan = monthlyWindow(new Date("2027-01-10T10:00:00Z"), IST);
    expect(jan.label).toBe("December 2026");
    expect(jan.previousFirstDay).toEqual({ year: 2026, month: 11, day: 1 });
    const mar = monthlyWindow(new Date("2027-03-05T10:00:00Z"), IST);
    expect(mar.label).toBe("February 2027");
    expect(mar.lastDay).toEqual({ year: 2027, month: 2, day: 28 });
    expect(windowDays(mar)).toBe(28);
  });

  it("uses the business's own month, so a late evening in one zone is the next month in another", () => {
    // 31 October 2026 20:00 UTC is already 1 November in India but still 31 October in New York.
    const instant = new Date("2026-10-31T20:00:00Z");
    expect(monthlyWindow(instant, IST).label).toBe("October 2026");
    expect(monthlyWindow(instant, "America/New_York").label).toBe("September 2026");
  });
});
