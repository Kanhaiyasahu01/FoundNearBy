/**
 * The festival and season calendar: the occasions a local business posts about, and the dates they fall
 * on, by country. Pure, no I/O. Fixed dates and "second Sunday of May" style rules are computed; Easter
 * is computed; the **lunar festivals (Diwali, Holi, Eid and the rest) are a table** read from
 * timeanddate.com on 2026-11-25 and stop at `CALENDAR_CONFIRMED_THROUGH`: past that year they are simply
 * not listed, never guessed. Extend the table each year.
 */

/** The countries the calendar tells apart; anything else gets the occasions common to every country. */
export type OccasionRegion = "IN" | "US" | "GB" | "AE" | "OTHER";

/** The last year every table date has been checked for. After it, table festivals are not listed. */
export const CALENDAR_CONFIRMED_THROUGH = 2028;

/** The calendar's region for an ISO country code (as stored on a location); unknown or missing is "OTHER". */
export function regionOf(country: string | null | undefined): OccasionRegion {
  const code = (country ?? "").trim().toUpperCase();
  if (code === "IN" || code === "US" || code === "GB" || code === "AE") return code;
  if (code === "UK") return "GB";
  return "OTHER";
}

type Rule =
  | { kind: "fixed"; month: number; day: number }
  /** The nth weekday of a month (weekday 0 is Sunday), optionally shifted by whole days (Black Friday). */
  | { kind: "nth"; month: number; weekday: number; n: number; offsetDays?: number }
  | { kind: "last"; month: number; weekday: number }
  /** Easter Sunday plus this many days (Mothering Sunday is minus 21). */
  | { kind: "easter"; offset: number }
  /** A date taken from a source for each year; years not listed have no date. */
  | { kind: "table"; dates: Readonly<Record<number, string>> };

/** One occasion in the calendar. */
export type Occasion = {
  id: string;
  /** What the owner and customers call it. */
  name: string;
  /** One lower-case word that matches a photo tag the owner may have used ("diwali"). */
  tag: string;
  /** The regions that keep it; "all" means every region, including "OTHER". */
  regions: readonly OccasionRegion[] | "all";
  rule: Rule;
};

const WEEKDAY = { sun: 0, mon: 1, thu: 4 } as const;

/** The occasions, in no particular order. Names are the common English names. */
export const OCCASIONS: readonly Occasion[] = [
  { id: "new-year", name: "New Year", tag: "newyear", regions: "all", rule: { kind: "fixed", month: 1, day: 1 } },
  { id: "republic-day-in", name: "Republic Day", tag: "republicday", regions: ["IN"], rule: { kind: "fixed", month: 1, day: 26 } },
  { id: "valentines-day", name: "Valentine's Day", tag: "valentines", regions: "all", rule: { kind: "fixed", month: 2, day: 14 } },
  {
    id: "chinese-new-year",
    name: "Chinese New Year",
    tag: "lunarnewyear",
    regions: "all",
    rule: { kind: "table", dates: { 2026: "2026-02-17", 2027: "2027-02-06", 2028: "2028-01-26" } },
  },
  {
    id: "ramadan-start",
    name: "the start of Ramadan",
    tag: "ramadan",
    regions: "all",
    rule: { kind: "table", dates: { 2026: "2026-02-19", 2027: "2027-02-09", 2028: "2028-01-29" } },
  },
  { id: "womens-day", name: "International Women's Day", tag: "womensday", regions: "all", rule: { kind: "fixed", month: 3, day: 8 } },
  {
    id: "holi",
    name: "Holi",
    tag: "holi",
    regions: ["IN", "US", "GB", "AE"],
    rule: { kind: "table", dates: { 2026: "2026-03-04", 2027: "2027-03-22", 2028: "2028-03-11" } },
  },
  {
    id: "eid-al-fitr",
    name: "Eid al-Fitr",
    tag: "eid",
    regions: "all",
    // 2027 and 2028 are marked tentative on the source: the date moves by a day with the moon.
    rule: { kind: "table", dates: { 2026: "2026-03-21", 2027: "2027-03-10", 2028: "2028-02-27" } },
  },
  { id: "easter", name: "Easter", tag: "easter", regions: ["US", "GB", "OTHER"], rule: { kind: "easter", offset: 0 } },
  { id: "mothering-sunday-gb", name: "Mothering Sunday", tag: "mothersday", regions: ["GB"], rule: { kind: "easter", offset: -21 } },
  {
    id: "mothers-day",
    name: "Mother's Day",
    tag: "mothersday",
    regions: ["US", "IN", "AE", "OTHER"],
    rule: { kind: "nth", month: 5, weekday: WEEKDAY.sun, n: 2 },
  },
  {
    id: "eid-al-adha",
    name: "Eid al-Adha",
    tag: "eid",
    regions: "all",
    rule: { kind: "table", dates: { 2026: "2026-05-28", 2027: "2027-05-17", 2028: "2028-05-06" } },
  },
  { id: "memorial-day-us", name: "Memorial Day", tag: "memorialday", regions: ["US"], rule: { kind: "last", month: 5, weekday: WEEKDAY.mon } },
  { id: "fathers-day", name: "Father's Day", tag: "fathersday", regions: ["US", "IN", "GB", "OTHER"], rule: { kind: "nth", month: 6, weekday: WEEKDAY.sun, n: 3 } },
  { id: "independence-day-us", name: "Independence Day", tag: "july4", regions: ["US"], rule: { kind: "fixed", month: 7, day: 4 } },
  { id: "independence-day-in", name: "Independence Day", tag: "independenceday", regions: ["IN"], rule: { kind: "fixed", month: 8, day: 15 } },
  {
    id: "raksha-bandhan",
    name: "Raksha Bandhan",
    tag: "rakhi",
    regions: ["IN", "US", "GB", "AE"],
    rule: { kind: "table", dates: { 2026: "2026-08-28", 2027: "2027-08-17", 2028: "2028-08-05" } },
  },
  {
    id: "ganesh-chaturthi",
    name: "Ganesh Chaturthi",
    tag: "ganesh",
    regions: ["IN", "US", "GB", "AE"],
    rule: { kind: "table", dates: { 2026: "2026-09-14", 2027: "2027-09-04", 2028: "2028-08-23" } },
  },
  { id: "labor-day-us", name: "Labor Day", tag: "laborday", regions: ["US"], rule: { kind: "nth", month: 9, weekday: WEEKDAY.mon, n: 1 } },
  {
    id: "dussehra",
    name: "Dussehra",
    tag: "dussehra",
    regions: ["IN", "US", "GB", "AE"],
    rule: { kind: "table", dates: { 2026: "2026-10-20", 2027: "2027-10-09", 2028: "2028-09-27" } },
  },
  {
    id: "diwali",
    name: "Diwali",
    tag: "diwali",
    regions: ["IN", "US", "GB", "AE"],
    rule: { kind: "table", dates: { 2026: "2026-11-08", 2027: "2027-10-29", 2028: "2028-10-17" } },
  },
  { id: "halloween", name: "Halloween", tag: "halloween", regions: ["US", "GB", "OTHER"], rule: { kind: "fixed", month: 10, day: 31 } },
  { id: "bonfire-night-gb", name: "Bonfire Night", tag: "bonfire", regions: ["GB"], rule: { kind: "fixed", month: 11, day: 5 } },
  { id: "thanksgiving-us", name: "Thanksgiving", tag: "thanksgiving", regions: ["US"], rule: { kind: "nth", month: 11, weekday: WEEKDAY.thu, n: 4 } },
  {
    id: "black-friday",
    name: "Black Friday",
    tag: "blackfriday",
    regions: ["US", "GB", "AE", "OTHER"],
    rule: { kind: "nth", month: 11, weekday: WEEKDAY.thu, n: 4, offsetDays: 1 },
  },
  { id: "uae-national-day", name: "UAE National Day", tag: "nationalday", regions: ["AE"], rule: { kind: "fixed", month: 12, day: 2 } },
  { id: "christmas", name: "Christmas", tag: "christmas", regions: "all", rule: { kind: "fixed", month: 12, day: 25 } },
];

/** A calendar date as year, month (1 to 12) and day. */
type Ymd = { year: number; month: number; day: number };

const DAY_MS = 24 * 60 * 60 * 1000;

function utcMs({ year, month, day }: Ymd): number {
  return Date.UTC(year, month - 1, day);
}

function fromMs(ms: number): Ymd {
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** "YYYY-MM-DD" for a date. */
export function formatYmd({ year, month, day }: Ymd): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Parse "YYYY-MM-DD" into a date, or null if it is not one. */
export function parseYmd(value: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const check = fromMs(utcMs(date));
  return check.year === date.year && check.month === date.month && check.day === date.day ? date : null;
}

/** Easter Sunday (Western) for a year, by the anonymous Gregorian algorithm. */
export function easterSunday(year: number): Ymd {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

function nthWeekday(year: number, month: number, weekday: number, n: number): Ymd {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  return { year, month, day };
}

function lastWeekday(year: number, month: number, weekday: number): Ymd {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastWd = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  return { year, month, day: lastDay - ((lastWd - weekday + 7) % 7) };
}

/** The date an occasion falls on in a year, or null when the calendar has no date for that year. */
export function occasionDate(occasion: Occasion, year: number): Ymd | null {
  const rule = occasion.rule;
  switch (rule.kind) {
    case "fixed":
      return { year, month: rule.month, day: rule.day };
    case "nth": {
      const base = nthWeekday(year, rule.month, rule.weekday, rule.n);
      return rule.offsetDays ? fromMs(utcMs(base) + rule.offsetDays * DAY_MS) : base;
    }
    case "last":
      return lastWeekday(year, rule.month, rule.weekday);
    case "easter":
      return fromMs(utcMs(easterSunday(year)) + rule.offset * DAY_MS);
    case "table": {
      const value = rule.dates[year];
      return value ? parseYmd(value) : null;
    }
  }
}

/** Whether a region keeps an occasion. */
export function keeps(occasion: Occasion, region: OccasionRegion): boolean {
  return occasion.regions === "all" || occasion.regions.includes(region);
}

/** An occasion that is coming up. */
export type UpcomingOccasion = {
  occasion: Occasion;
  /** "YYYY-MM-DD". */
  date: string;
  /** Whole days from today (0 is today). */
  daysAway: number;
};

/**
 * The occasions a region keeps that fall from `fromDays` to `toDays` after `today` (inclusive), soonest
 * first. `today` is the business's own calendar date ("YYYY-MM-DD"), so a late evening in one time zone
 * is not mistaken for tomorrow.
 */
export function upcomingOccasions(input: {
  today: string;
  country: string | null | undefined;
  fromDays: number;
  toDays: number;
}): UpcomingOccasion[] {
  const today = parseYmd(input.today);
  if (!today) return [];
  const region = regionOf(input.country);
  const todayMs = utcMs(today);
  const found: UpcomingOccasion[] = [];
  for (const occasion of OCCASIONS) {
    if (!keeps(occasion, region)) continue;
    // This year and the next, so a window across New Year still finds January's occasions.
    for (const year of [today.year, today.year + 1]) {
      const date = occasionDate(occasion, year);
      if (!date) continue;
      const daysAway = Math.round((utcMs(date) - todayMs) / DAY_MS);
      if (daysAway >= input.fromDays && daysAway <= input.toDays) {
        found.push({ occasion, date: formatYmd(date), daysAway });
      }
    }
  }
  return found.sort((a, b) => a.daysAway - b.daysAway || a.occasion.id.localeCompare(b.occasion.id));
}

/** A date's "YYYY-MM-DD" in a time zone, for the business's own "today". */
export function localDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
