import {
  CALENDAR_CONFIRMED_THROUGH,
  OCCASIONS,
  easterSunday,
  formatYmd,
  localDate,
  occasionDate,
  parseYmd,
  regionOf,
  upcomingOccasions,
  type Occasion,
} from "@/server/occasions/calendar";

const byId = (id: string): Occasion => {
  const found = OCCASIONS.find((o) => o.id === id);
  if (!found) throw new Error(`no occasion ${id}`);
  return found;
};
const dateOf = (id: string, year: number) => {
  const ymd = occasionDate(byId(id), year);
  return ymd ? formatYmd(ymd) : null;
};

describe("the dates the calendar computes", () => {
  it("finds Easter by the standard algorithm", () => {
    expect(formatYmd(easterSunday(2026))).toBe("2026-04-05");
    expect(formatYmd(easterSunday(2027))).toBe("2027-03-28");
    expect(formatYmd(easterSunday(2028))).toBe("2028-04-16");
  });

  it("finds the Nth or last weekday of a month, and days around Easter and Thanksgiving", () => {
    expect(dateOf("mothers-day", 2026)).toBe("2026-05-10");
    expect(dateOf("mothers-day", 2027)).toBe("2027-05-09");
    expect(dateOf("fathers-day", 2026)).toBe("2026-06-21");
    expect(dateOf("memorial-day-us", 2026)).toBe("2026-05-25");
    expect(dateOf("labor-day-us", 2026)).toBe("2026-09-07");
    expect(dateOf("thanksgiving-us", 2026)).toBe("2026-11-26");
    expect(dateOf("black-friday", 2026)).toBe("2026-11-27");
    expect(dateOf("mothering-sunday-gb", 2026)).toBe("2026-03-15");
    expect(dateOf("mothering-sunday-gb", 2027)).toBe("2027-03-07");
  });

  it("uses fixed dates for the fixed days", () => {
    expect(dateOf("christmas", 2026)).toBe("2026-12-25");
    expect(dateOf("independence-day-in", 2027)).toBe("2027-08-15");
    expect(dateOf("republic-day-in", 2027)).toBe("2027-01-26");
  });

  it("reads the lunar festivals from the table, and has no date for a year the table does not cover", () => {
    expect(dateOf("diwali", 2026)).toBe("2026-11-08");
    expect(dateOf("diwali", 2027)).toBe("2027-10-29");
    expect(dateOf("holi", 2027)).toBe("2027-03-22");
    expect(dateOf("eid-al-fitr", 2026)).toBe("2026-03-21");
    expect(dateOf("chinese-new-year", 2027)).toBe("2027-02-06");
    expect(dateOf("diwali", CALENDAR_CONFIRMED_THROUGH + 1)).toBeNull();
  });

  it("has a table date for every table occasion in every confirmed year, in the year it names", () => {
    for (const occasion of OCCASIONS) {
      if (occasion.rule.kind !== "table") continue;
      for (const year of [2026, 2027, CALENDAR_CONFIRMED_THROUGH]) {
        const date = occasionDate(occasion, year);
        expect(date).not.toBeNull();
        expect(date?.year).toBe(year);
      }
    }
  });

  it("gives every occasion a unique id and a single-word tag", () => {
    expect(new Set(OCCASIONS.map((o) => o.id)).size).toBe(OCCASIONS.length);
    for (const occasion of OCCASIONS) expect(occasion.tag).toMatch(/^[a-z0-9]+$/);
  });
});

describe("regionOf and date parsing", () => {
  it("maps a country code to a region, and anything else to OTHER", () => {
    expect(regionOf("in")).toBe("IN");
    expect(regionOf("US")).toBe("US");
    expect(regionOf("UK")).toBe("GB");
    expect(regionOf("AU")).toBe("OTHER");
    expect(regionOf(null)).toBe("OTHER");
  });

  it("parses real dates only", () => {
    expect(parseYmd("2026-11-08")).toEqual({ year: 2026, month: 11, day: 8 });
    expect(parseYmd("2026-02-30")).toBeNull();
    expect(parseYmd("tomorrow")).toBeNull();
  });

  it("gives a business's own calendar date in its time zone", () => {
    // 20:00 UTC on 7 Nov is already 8 Nov in India (+5:30).
    const now = new Date("2026-11-07T20:00:00Z");
    expect(localDate(now, "Asia/Kolkata")).toBe("2026-11-08");
    expect(localDate(now, "UTC")).toBe("2026-11-07");
  });
});

describe("upcomingOccasions: what is coming for a country", () => {
  it("lists the occasions inside the window, soonest first, with the days to go", () => {
    const found = upcomingOccasions({ today: "2026-10-25", country: "IN", fromDays: 2, toDays: 21 });
    expect(found.map((f) => f.occasion.id)).toEqual(["diwali"]);
    expect(found[0]).toMatchObject({ date: "2026-11-08", daysAway: 14 });
  });

  it("leaves out an occasion that is too soon, or too far", () => {
    expect(upcomingOccasions({ today: "2026-11-07", country: "IN", fromDays: 2, toDays: 21 })).toEqual([]);
    expect(upcomingOccasions({ today: "2026-09-01", country: "IN", fromDays: 2, toDays: 21 }).map((f) => f.occasion.id)).not.toContain("diwali");
  });

  it("keeps each country's own occasions apart", () => {
    const window = { today: "2026-11-15", fromDays: 2, toDays: 45 };
    const us = upcomingOccasions({ ...window, country: "US" }).map((f) => f.occasion.id);
    expect(us).toEqual(expect.arrayContaining(["thanksgiving-us", "black-friday", "christmas"]));
    const inIndia = upcomingOccasions({ ...window, country: "IN" }).map((f) => f.occasion.id);
    expect(inIndia).toContain("christmas");
    expect(inIndia).not.toContain("thanksgiving-us");
    const gb = upcomingOccasions({ ...window, country: "GB" }).map((f) => f.occasion.id);
    expect(gb).not.toContain("thanksgiving-us");
  });

  it("finds January's occasions from late December, across the new year", () => {
    const found = upcomingOccasions({ today: "2026-12-20", country: "IN", fromDays: 2, toDays: 40 }).map((f) => f.occasion.id);
    expect(found).toEqual(expect.arrayContaining(["christmas", "new-year", "republic-day-in"]));
  });

  it("returns nothing for a date that is not a date", () => {
    expect(upcomingOccasions({ today: "soon", country: "IN", fromDays: 0, toDays: 30 })).toEqual([]);
  });
});
