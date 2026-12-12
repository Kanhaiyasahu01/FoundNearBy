import type { UpdateDone, UpdatePerformance } from "@/server/updates/model";
import type { UpdateWindow } from "@/server/updates/windows";

/**
 * The numbers the in-app monthly report draws, in the way a leading competitor's report words them ("+35% vs. March"). Pure, like the rest
 * of the update model: nothing is invented, a missing baseline says nothing instead of "0%", and Google data that has not been
 * shared stays absent.
 */

export type ReportChange = { text: string; tone: "up" | "down" | "flat" };

export type ReportTile = {
  id: "calls" | "directions" | "websiteClicks";
  label: string;
  value: number;
  change: ReportChange | null;
};

const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "March" for the month before the one the report covers. */
export function previousMonthName(window: UpdateWindow): string {
  return MONTHS_LONG[window.previousFirstDay.month - 1] ?? "the month before";
}

/**
 * How a number moved against the month before, as a percentage. Null when there is nothing to compare with. Going up from zero
 * has no percentage, so it says so; a change too small to round to a whole percent is "about the same".
 */
export function percentChange(value: number, previous: number | null, versus: string): ReportChange | null {
  if (previous === null) return null;
  if (value === previous) return { text: `same as ${versus}`, tone: "flat" };
  if (previous === 0) return { text: `up from 0 in ${versus}`, tone: value > 0 ? "up" : "flat" };
  const pct = Math.round(((value - previous) / previous) * 100);
  if (pct === 0) return { text: `about the same as ${versus}`, tone: "flat" };
  return pct > 0 ? { text: `+${pct}% vs. ${versus}`, tone: "up" } : { text: `${pct}% vs. ${versus}`, tone: "down" };
}

/** The three headline tiles, or null when Google has not shared the numbers (never three zeros). */
export function reportTiles(performance: UpdatePerformance, versus: string): ReportTile[] | null {
  if (performance === null) return null;
  const tile = (id: ReportTile["id"], label: string, metric: { value: number; previous: number | null }): ReportTile => ({
    id,
    label,
    value: metric.value,
    change: percentChange(metric.value, metric.previous, versus),
  });
  return [
    tile("calls", "Calls", performance.calls),
    tile("directions", "Direction requests", performance.directions),
    tile("websiteClicks", "Website clicks", performance.websiteClicks),
  ];
}

export type WorkRow = { id: keyof UpdateDone; label: string; count: number };

/** "Work completed this month": the four kinds of work FoundNearBy sends to Google, each with its real count. */
export function workRows(done: UpdateDone): WorkRow[] {
  return [
    { id: "posts", label: "Google posts published", count: done.posts },
    { id: "replies", label: "Review replies", count: done.replies },
    { id: "photos", label: "Photos added", count: done.photos },
    { id: "profile", label: "Profile updates", count: done.profile },
  ];
}

/** True when nothing was sent in the period, so the report can say so in a sentence instead of four zeros. */
export function nothingDone(done: UpdateDone): boolean {
  return done.posts + done.replies + done.photos + done.profile === 0;
}
