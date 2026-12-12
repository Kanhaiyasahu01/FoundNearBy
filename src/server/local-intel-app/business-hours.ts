import { z } from "zod";

/**
 * Opening hours, so a Maps ranking scan is made while the business is open, as a leading competitor does (a scan made at 2 AM can show an open
 * business as invisible). Pure: nothing here reads the clock or the database. The hours are the weekly periods FoundNearBy keeps for a
 * Google profile; anything unreadable or missing means "unknown", and unknown never delays a scan.
 */

const WEEKDAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;
const weekday = z.enum(WEEKDAYS);
const timeOfDay = z.object({ hours: z.number().int().min(0).max(24), minutes: z.number().int().min(0).max(59) });
const hoursSchema = z.object({
  periods: z.array(z.object({ openDay: weekday, closeDay: weekday, openTime: timeOfDay, closeTime: timeOfDay })),
});

/** Weekly opening hours, as stored for a profile. */
export type OpeningHours = z.infer<typeof hoursSchema>;

const MINUTE_S = 60;
const WEEK_S = 7 * 24 * 60 * MINUTE_S;

/** Reads stored hours (any JSON) into a trusted shape, or null when there are none or they are not valid. */
export function parseOpeningHours(value: unknown): OpeningHours | null {
  const parsed = hoursSchema.safeParse(value);
  return parsed.success && parsed.data.periods.length > 0 ? parsed.data : null;
}

/** Seconds since the start of the week (Sunday 00:00) in the business's own time zone, or null for a time zone we cannot read. */
function localWeekSecond(instant: Date, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(instant);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const day = WEEKDAYS.indexOf(get("weekday").toUpperCase() as (typeof WEEKDAYS)[number]);
    if (day < 0) return null;
    return day * 86_400 + Number(get("hour")) * 3_600 + Number(get("minute")) * MINUTE_S + Number(get("second"));
  } catch {
    return null;
  }
}

const periodSecond = (day: (typeof WEEKDAYS)[number], time: { hours: number; minutes: number }) =>
  WEEKDAYS.indexOf(day) * 86_400 + time.hours * 3_600 + time.minutes * MINUTE_S;

/**
 * How long to wait, in milliseconds, until the business is open: 0 when it is open now, and also 0 when its hours are not known or
 * its time zone cannot be read (so a scan is never held back for a guess). Handles a period that runs past midnight or across the end
 * of the week, and a business open all day.
 */
export function msUntilOpen(hours: OpeningHours | null, timeZone: string, now: Date): number {
  if (hours === null || hours.periods.length === 0) return 0;
  const nowSecond = localWeekSecond(now, timeZone);
  if (nowSecond === null) return 0;

  let wait = Infinity;
  for (const period of hours.periods) {
    const open = periodSecond(period.openDay, period.openTime);
    let close = periodSecond(period.closeDay, period.closeTime);
    if (close <= open) close += WEEK_S;
    for (const shift of [-WEEK_S, 0, WEEK_S]) {
      const start = open + shift;
      const end = close + shift;
      if (nowSecond >= start && nowSecond < end) return 0;
      if (start > nowSecond) wait = Math.min(wait, start - nowSecond);
    }
  }
  return Number.isFinite(wait) ? wait * 1000 : 0;
}
