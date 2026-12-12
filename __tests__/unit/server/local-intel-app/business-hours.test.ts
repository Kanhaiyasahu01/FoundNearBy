import { msUntilOpen, parseOpeningHours, type OpeningHours } from "@/server/local-intel-app/business-hours";

const period = (day: string, from: [number, number], to: [number, number], closeDay = day) => ({
  openDay: day,
  closeDay,
  openTime: { hours: from[0], minutes: from[1] },
  closeTime: { hours: to[0], minutes: to[1] },
});
const weekdays = (from: [number, number], to: [number, number]) =>
  parseOpeningHours({ periods: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].map((d) => period(d, from, to)) }) as OpeningHours;

const IST = "Asia/Kolkata";
const NY = "America/New_York";
/** A Monday, 12:00 in India (06:30 UTC). */
const MON_NOON_IST = new Date("2026-11-30T06:30:00Z");
const HOUR = 3_600_000;

describe("msUntilOpen", () => {
  it("is zero while the business is open", () => {
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, MON_NOON_IST)).toBe(0);
  });

  it("is zero at the exact moment it opens, and counts down to it just before", () => {
    const opens = new Date("2026-11-30T03:30:00Z"); // Monday 09:00 IST
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, opens)).toBe(0);
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, new Date(opens.getTime() - 90_000))).toBe(90_000);
  });

  it("waits until tomorrow's opening after closing time", () => {
    const night = new Date("2026-11-30T18:30:00Z"); // Monday 00:00... Tuesday 00:00 IST
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, night)).toBe(9 * HOUR);
  });

  it("is zero exactly at closing time minus a moment, and not after closing", () => {
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, new Date("2026-11-30T12:29:59Z"))).toBe(0);
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), IST, new Date("2026-11-30T12:30:00Z"))).toBeGreaterThan(0);
  });

  it("skips the weekend to Monday morning", () => {
    const fridayNight = new Date("2026-12-04T15:00:00Z"); // Friday 20:30 IST
    const wait = msUntilOpen(weekdays([9, 0], [18, 0]), IST, fridayNight);
    expect(wait).toBe((2 * 24 + 12.5) * HOUR); // Sat, Sun, then 09:00 Monday
  });

  it("waits for the right day when only some days are open", () => {
    const hours = parseOpeningHours({ periods: [period("WEDNESDAY", [10, 0], [14, 0])] }) as OpeningHours;
    expect(msUntilOpen(hours, IST, MON_NOON_IST)).toBe((2 * 24 - 2) * HOUR); // Monday 12:00 to Wednesday 10:00
  });

  it("treats a business open all day, every day, as open now", () => {
    const hours = parseOpeningHours({ periods: ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"].map((d) => period(d, [0, 0], [24, 0])) }) as OpeningHours;
    expect(msUntilOpen(hours, IST, MON_NOON_IST)).toBe(0);
  });

  it("handles a late night that runs past midnight into the next day", () => {
    const bar = parseOpeningHours({ periods: [period("FRIDAY", [18, 0], [2, 0], "SATURDAY")] }) as OpeningHours;
    expect(msUntilOpen(bar, IST, new Date("2026-12-04T17:30:00Z"))).toBe(0); // Friday 23:00 IST
    expect(msUntilOpen(bar, IST, new Date("2026-12-04T20:29:59Z"))).toBe(0); // Saturday 01:59:59 IST, still open
    expect(msUntilOpen(bar, IST, new Date("2026-12-04T20:30:00Z"))).toBe((6 * 24 + 16) * HOUR); // Saturday 02:00 IST: closed until next Friday 18:00
  });

  it("handles a period that wraps from the end of the week to the start", () => {
    const hours = parseOpeningHours({ periods: [period("SATURDAY", [22, 0], [3, 0], "SUNDAY")] }) as OpeningHours;
    expect(msUntilOpen(hours, IST, new Date("2026-12-05T18:30:00Z"))).toBe(0); // Sunday 00:00 IST
    expect(msUntilOpen(hours, IST, new Date("2026-11-30T06:30:00Z"))).toBeGreaterThan(0);
  });

  it("uses the business's own time zone, not the server's", () => {
    // The same instant is Monday 12:00 in India (open) and Sunday 01:30 in New York (closed until Monday morning).
    const hours = weekdays([9, 0], [18, 0]);
    expect(msUntilOpen(hours, IST, MON_NOON_IST)).toBe(0);
    expect(msUntilOpen(hours, NY, MON_NOON_IST)).toBeGreaterThan(0);
  });

  it("follows a daylight-saving change in the business's zone", () => {
    const hours = weekdays([9, 0], [18, 0]);
    const beforeSwitch = new Date("2026-03-06T23:00:00Z"); // Friday evening in New York, before the spring change
    expect(msUntilOpen(hours, NY, beforeSwitch)).toBeGreaterThan(60 * HOUR);
  });

  it("never holds a scan back for hours it does not know", () => {
    expect(msUntilOpen(null, IST, MON_NOON_IST)).toBe(0);
    expect(msUntilOpen({ periods: [] }, IST, MON_NOON_IST)).toBe(0);
  });

  it("never holds a scan back for a time zone it cannot read", () => {
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), "Not/AZone", MON_NOON_IST)).toBe(0);
    expect(msUntilOpen(weekdays([9, 0], [18, 0]), "", MON_NOON_IST)).toBe(0);
  });
});

describe("parseOpeningHours", () => {
  it("accepts stored weekly hours", () => {
    expect(parseOpeningHours({ periods: [period("MONDAY", [9, 0], [17, 30])] })?.periods).toHaveLength(1);
  });

  it.each([null, undefined, 5, "text", [], {}, { periods: [] }, { periods: "x" }, { periods: [{ openDay: "FUNDAY" }] }, { periods: [period("MONDAY", [25, 0], [17, 0])] }])(
    "reads %p as unknown",
    (value) => {
      expect(parseOpeningHours(value)).toBeNull();
    },
  );
});
