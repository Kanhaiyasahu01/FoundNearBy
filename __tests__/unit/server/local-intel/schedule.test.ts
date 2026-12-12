import { isScanDue, nextScanDate, scanDayFor, staggerDay } from "@/server/local-intel/core/schedule";

describe("staggerDay", () => {
  it("is stable for a subject and always a valid day that every month has", () => {
    for (const ref of ["a", "cmx2uj1pj0004im03xuegdp4m", "cmwyqe06u0007cu03idteq1ch", "x".repeat(200), ""]) {
      const day = staggerDay(ref);
      expect(day).toBe(staggerDay(ref));
      expect(day).toBeGreaterThanOrEqual(1);
      expect(day).toBeLessThanOrEqual(27);
    }
  });

  it("spreads many subjects across the month instead of piling them on one day", () => {
    const days = new Set(Array.from({ length: 300 }, (_, i) => staggerDay(`subject-${i}`)));
    expect(days.size).toBeGreaterThan(20);
  });
});

describe("isScanDue", () => {
  const subjectRef = "cmx2uj1pj0004im03xuegdp4m";
  const day = staggerDay(subjectRef);
  const at = (d: number, month = 11) => new Date(Date.UTC(2026, month, d, 6, 0, 0));

  it("is due at once when never scanned, whatever the day of the month: the first scan is made straight after setup", () => {
    for (const d of [1, day - 1, day, 28]) if (d >= 1) expect(isScanDue({ now: at(d), subjectRef, lastScanAt: null })).toBe(true);
  });

  it("waits for the subject's day in a month after the first scan", () => {
    const lastMonth = at(15, 10);
    if (day > 1) expect(isScanDue({ now: at(day - 1), subjectRef, lastScanAt: lastMonth })).toBe(false);
    expect(isScanDue({ now: at(day), subjectRef, lastScanAt: lastMonth })).toBe(true);
    expect(isScanDue({ now: at(28), subjectRef, lastScanAt: lastMonth })).toBe(true);
  });

  it("is not due again in a month that already has a scan", () => {
    expect(isScanDue({ now: at(28), subjectRef, lastScanAt: at(2) })).toBe(false);
  });

  it("is due again in the next month, from that month's day", () => {
    const last = at(day, 10); // November 2026 is month index 10
    expect(isScanDue({ now: at(day, 11), subjectRef, lastScanAt: last })).toBe(true);
    if (day > 1) expect(isScanDue({ now: at(day - 1, 11), subjectRef, lastScanAt: last })).toBe(false);
  });

  it("treats the same month of a different year as a new month", () => {
    expect(isScanDue({ now: new Date(Date.UTC(2027, 11, 28)), subjectRef, lastScanAt: new Date(Date.UTC(2026, 11, 28)) })).toBe(true);
  });
});

describe("the day the owner chooses", () => {
  const subjectRef = "cmx2uj1pj0004im03xuegdp4m";
  const at = (d: number, month = 11) => new Date(Date.UTC(2026, month, d, 6, 0, 0));

  it("is used instead of the staggered day, from the 1st to the 28th", () => {
    for (const day of [1, 5, 15, 28]) expect(scanDayFor(subjectRef, day)).toBe(day);
  });

  it("falls back to the staggered day when none is chosen, or the choice is not a day every month has", () => {
    for (const bad of [null, undefined, 0, 29, 31, -3, 2.5, Number.NaN]) expect(scanDayFor(subjectRef, bad)).toBe(staggerDay(subjectRef));
  });

  it("makes the next month's scan due on the chosen day, not before and not on the staggered one", () => {
    const lastMonth = at(15, 10);
    expect(isScanDue({ now: at(9), subjectRef, lastScanAt: lastMonth, preferredDay: 10 })).toBe(false);
    expect(isScanDue({ now: at(10), subjectRef, lastScanAt: lastMonth, preferredDay: 10 })).toBe(true);
    expect(isScanDue({ now: at(1), subjectRef, lastScanAt: lastMonth, preferredDay: 1 })).toBe(true);
  });

  it("does not hold the very first scan back for the chosen day", () => {
    expect(isScanDue({ now: at(3), subjectRef, lastScanAt: null, preferredDay: 20 })).toBe(true);
  });

  it("still allows only one scan a month, whichever day was chosen", () => {
    expect(isScanDue({ now: at(20), subjectRef, lastScanAt: at(10), preferredDay: 10 })).toBe(false);
    expect(isScanDue({ now: at(10, 0), subjectRef, lastScanAt: at(10), preferredDay: 10 })).toBe(true);
  });
});

describe("nextScanDate", () => {
  const subjectRef = "cmx2uj1pj0004im03xuegdp4m";
  const at = (d: number, month = 11) => new Date(Date.UTC(2026, month, d, 6, 0, 0));
  const day = (date: Date) => [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];

  it("is today for a business never scanned, whatever its chosen day", () => {
    expect(day(nextScanDate({ now: at(3), subjectRef, lastScanAt: null, preferredDay: 12 }))).toEqual([2026, 11, 3]);
    expect(day(nextScanDate({ now: at(14), subjectRef, lastScanAt: null }))).toEqual([2026, 11, 14]);
  });

  it("is the chosen day later this month when last month's scan is done and the day has not arrived", () => {
    expect(day(nextScanDate({ now: at(3), subjectRef, lastScanAt: at(15, 10), preferredDay: 12 }))).toEqual([2026, 11, 12]);
  });

  it("is today when a scan is due now", () => {
    expect(day(nextScanDate({ now: at(14), subjectRef, lastScanAt: at(15, 10), preferredDay: 12 }))).toEqual([2026, 11, 14]);
    expect(day(nextScanDate({ now: at(12), subjectRef, lastScanAt: at(15, 10), preferredDay: 12 }))).toEqual([2026, 11, 12]);
  });

  it("is the chosen day next month once this month's scan is done", () => {
    expect(day(nextScanDate({ now: at(14), subjectRef, lastScanAt: at(12), preferredDay: 12 }))).toEqual([2027, 0, 12]);
    expect(day(nextScanDate({ now: at(3), subjectRef, lastScanAt: at(1), preferredDay: 12 }))).toEqual([2027, 0, 12]);
  });

  it("rolls over the end of the year", () => {
    expect(day(nextScanDate({ now: at(20, 11), subjectRef, lastScanAt: at(5, 11), preferredDay: 5 }))).toEqual([2027, 0, 5]);
  });

  it("uses the staggered day when none is chosen", () => {
    const staggered = staggerDay(subjectRef);
    const next = nextScanDate({ now: at(1), subjectRef, lastScanAt: at(1) });
    expect(day(next)).toEqual([2027, 0, staggered]);
  });

  it("agrees with isScanDue: the day it names is a day the scan is due", () => {
    for (const preferredDay of [1, 7, 28]) {
      const next = nextScanDate({ now: at(2), subjectRef, lastScanAt: at(1), preferredDay });
      expect(isScanDue({ now: next, subjectRef, lastScanAt: at(1), preferredDay })).toBe(true);
    }
  });
});
