import { zonedDate, zonedWallTimeToUtc } from "@/server/posts/autopilot-model";
import { weekStartOf } from "@/server/optimization/weekly-plan";

/**
 * The periods the owner updates cover, in the business's own time zone. A weekly update reports the last
 * COMPLETE week (Monday to Sunday); a monthly report reports the last COMPLETE calendar month. Counting
 * back 7 or 30 days from now would mislabel the period and shift as the day changes, and Google's
 * numbers arrive a few days late, so only whole, finished periods are reported. Pure.
 */

/** A calendar date. */
export type Ymd = { year: number; month: number; day: number };

/** One reporting period and the period right before it, for "compared with". */
export type UpdateWindow = {
  kind: "weekly" | "monthly";
  /** First instant of the period (local midnight). */
  start: Date;
  /** First instant AFTER the period (exclusive). */
  end: Date;
  /** First instant of the period before this one. */
  previousStart: Date;
  /** First and last (inclusive) calendar day of the period, for Google's date-range calls. */
  firstDay: Ymd;
  lastDay: Ymd;
  previousFirstDay: Ymd;
  previousLastDay: Ymd;
  /** What the owner reads: "3 to 9 Nov 2026" or "October 2026". */
  label: string;
  /** Unique per business and period: the Monday's date for a week, "YYYY-MM" for a month. */
  key: string;
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;

function addDays(day: Ymd, days: number): Ymd {
  const d = new Date(Date.UTC(day.year, day.month - 1, day.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function parseKey(key: string): Ymd {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

/** Local midnight of a calendar day in a zone, as an instant. */
function startOfDay(day: Ymd, timeZone: string): Date {
  return zonedWallTimeToUtc({ y: day.year, m: day.month, d: day.day }, 0, timeZone);
}

function weekLabel(first: Ymd, last: Ymd): string {
  if (first.year === last.year && first.month === last.month) {
    return `${first.day} to ${last.day} ${MONTHS_SHORT[last.month - 1]} ${last.year}`;
  }
  const start = `${first.day} ${MONTHS_SHORT[first.month - 1]}`;
  return `${start}${first.year === last.year ? "" : ` ${first.year}`} to ${last.day} ${MONTHS_SHORT[last.month - 1]} ${last.year}`;
}

/** The last complete Monday-to-Sunday week before the week `now` falls in. */
export function weeklyWindow(now: Date, timeZone: string): UpdateWindow {
  const thisMonday = parseKey(weekStartOf(now, timeZone).key);
  const firstDay = addDays(thisMonday, -7);
  const lastDay = addDays(thisMonday, -1);
  const previousFirstDay = addDays(thisMonday, -14);
  const previousLastDay = addDays(thisMonday, -8);
  return {
    kind: "weekly",
    start: startOfDay(firstDay, timeZone),
    end: startOfDay(thisMonday, timeZone),
    previousStart: startOfDay(previousFirstDay, timeZone),
    firstDay,
    lastDay,
    previousFirstDay,
    previousLastDay,
    label: weekLabel(firstDay, lastDay),
    key: `${firstDay.year}-${String(firstDay.month).padStart(2, "0")}-${String(firstDay.day).padStart(2, "0")}`,
  };
}

/** The last complete calendar month before the month `now` falls in. */
export function monthlyWindow(now: Date, timeZone: string): UpdateWindow {
  const today = zonedDate(now, timeZone);
  const index = today.y * 12 + (today.m - 1);
  const monthOf = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
  const first = (i: number): Ymd => ({ ...monthOf(i), day: 1 });
  const last = (i: number): Ymd => addDays(first(i + 1), -1);
  const target = index - 1;
  const firstDay = first(target);
  return {
    kind: "monthly",
    start: startOfDay(firstDay, timeZone),
    end: startOfDay(first(index), timeZone),
    previousStart: startOfDay(first(target - 1), timeZone),
    firstDay,
    lastDay: last(target),
    previousFirstDay: first(target - 1),
    previousLastDay: last(target - 1),
    label: `${MONTHS_LONG[firstDay.month - 1]} ${firstDay.year}`,
    key: `${firstDay.year}-${String(firstDay.month).padStart(2, "0")}`,
  };
}

/**
 * The window for one named calendar month (`month` is 1 to 12), for opening a past report. It is the "last complete month" of a day in
 * the month after, so every rule about time zones and the month before stays in one place.
 */
export function monthlyWindowFor(year: number, month: number, timeZone: string): UpdateWindow {
  return monthlyWindow(zonedWallTimeToUtc({ y: year, m: month + 1, d: 15 }, 12, timeZone), timeZone);
}

/** Whole days in a window, for tests and labels. */
export function windowDays(window: UpdateWindow): number {
  return Math.round((window.end.getTime() - window.start.getTime()) / DAY_MS);
}
