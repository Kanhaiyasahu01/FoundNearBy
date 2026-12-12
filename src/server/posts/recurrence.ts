/** How often a post series repeats. `none` = a single scheduled post. */
export const POST_REPEATS = ["none", "weekly", "biweekly", "monthly"] as const;
export type PostRepeat = (typeof POST_REPEATS)[number];

/** Hard cap so a series stays reviewable (each one still needs approval). */
export const POST_SERIES_MAX = 8;
/** Last occurrence must fall inside this window from "now". */
export const POST_SERIES_WINDOW_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Narrow an untrusted form value to a known repeat, defaulting to `none`. */
export function parsePostRepeat(raw: FormDataEntryValue | null): PostRepeat {
  return POST_REPEATS.find((r) => r === raw) ?? "none";
}

/**
 * Add whole months in UTC, clamping to the last day of the target month
 * (Jan 31 + 1 month = Feb 28/29, never Mar 3).
 */
function addMonthsUtc(date: Date, months: number): Date {
  const target = new Date(date.getTime());
  const day = target.getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
}

/**
 * Expand a first post time into the full series of publish instants.
 * Pure: no I/O, so the rules (cadence, cap, window) are unit-tested.
 * Occurrences are always computed from the first date (not chained) so
 * monthly clamping never drifts the day-of-month.
 */
export function expandPostSchedule(
  first: Date,
  repeat: PostRepeat,
  occurrences: number
): Date[] {
  if (repeat === "none") return [first];
  const count = Math.min(Math.max(Math.trunc(occurrences), 1), POST_SERIES_MAX);
  return Array.from({ length: count }, (_, i) => {
    if (repeat === "monthly") return addMonthsUtc(first, i);
    const stepDays = repeat === "weekly" ? 7 : 14;
    return new Date(first.getTime() + i * stepDays * DAY_MS);
  });
}

/** Reject a series whose last post is beyond the allowed window. */
export function validatePostSeriesWindow(
  dates: readonly Date[],
  now = new Date()
): { ok: true } | { ok: false; error: string } {
  const last = dates[dates.length - 1];
  if (!last) return { ok: false, error: "Pick a start date" };
  if (last.getTime() > now.getTime() + POST_SERIES_WINDOW_DAYS * DAY_MS) {
    return {
      ok: false,
      error: `Keep the series within ${POST_SERIES_WINDOW_DAYS} days`,
    };
  }
  return { ok: true };
}
