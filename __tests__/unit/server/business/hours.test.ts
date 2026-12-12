import {
  canEditHoursInApp,
  formatRegularHours,
  parseRegularHours,
  regularHoursKey,
  serializeRegularHours,
} from "@/server/business/hours";

const sample = {
  periods: [
    {
      openDay: "MONDAY" as const,
      closeDay: "MONDAY" as const,
      openTime: { hours: 9, minutes: 0 },
      closeTime: { hours: 17, minutes: 30 },
    },
  ],
};

describe("regular hours helpers", () => {
  it("round-trips JSON and formats for owners", () => {
    const raw = serializeRegularHours(sample);
    expect(parseRegularHours(raw)).toEqual(sample);
    expect(formatRegularHours(sample)).toBe("Mon 09:00–17:30");
  });

  it("compares hours by sorted period keys", () => {
    expect(regularHoursKey(sample)).toBe("MONDAY|MONDAY|09:00|17:30");
  });

  it("rejects empty or malformed payloads", () => {
    expect(parseRegularHours(null)).toBeNull();
    expect(parseRegularHours("{}")).toBeNull();
    expect(parseRegularHours({ periods: [] })).toBeNull();
  });
});

describe("hours that end at midnight (24:00), as Google writes an all-day listing", () => {
  const allDay = {
    periods: [
      {
        openDay: "MONDAY" as const,
        closeDay: "MONDAY" as const,
        openTime: { hours: 0, minutes: 0 },
        closeTime: { hours: 24, minutes: 0 },
      },
    ],
  };

  it("keeps 24:00 as a valid closing time, so stored hours read back instead of vanishing", () => {
    expect(parseRegularHours(allDay)).toEqual(allDay);
    expect(parseRegularHours(JSON.stringify(allDay))).toEqual(allDay);
    expect(formatRegularHours(allDay)).toBe("Mon 00:00–24:00");
    expect(serializeRegularHours(allDay)).toBe(JSON.stringify(allDay));
  });

  it("refuses anything later than 24:00 and 24:00 as an opening time", () => {
    const withClose = (closeTime: { hours: number; minutes: number }) => ({ periods: [{ ...allDay.periods[0], closeTime }] });
    expect(parseRegularHours(withClose({ hours: 24, minutes: 30 }))).toBeNull();
    expect(parseRegularHours(withClose({ hours: 25, minutes: 0 }))).toBeNull();
    expect(parseRegularHours({ periods: [{ ...allDay.periods[0], openTime: { hours: 24, minutes: 0 } }] })).toBeNull();
  });
});

describe("canEditHoursInApp (the in-app editor holds one open and close time per day)", () => {
  const period = (openDay: "MONDAY" | "TUESDAY", openH: number, closeH: number, closeDay: "MONDAY" | "TUESDAY" = openDay) => ({
    openDay,
    closeDay,
    openTime: { hours: openH, minutes: 0 },
    closeTime: { hours: closeH, minutes: 0 },
  });

  it("accepts no hours, and one period per day", () => {
    expect(canEditHoursInApp(null)).toBe(true);
    expect(canEditHoursInApp({ periods: [period("MONDAY", 9, 18), period("TUESDAY", 9, 18)] })).toBe(true);
  });

  it("refuses a split shift, which sending the editor's version would delete", () => {
    expect(canEditHoursInApp({ periods: [period("MONDAY", 9, 13), period("MONDAY", 16, 21)] })).toBe(false);
  });

  it("refuses a period that runs past midnight", () => {
    expect(canEditHoursInApp({ periods: [period("MONDAY", 18, 2, "TUESDAY")] })).toBe(false);
  });
});
