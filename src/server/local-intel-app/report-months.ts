import { zonedDate } from "@/server/posts/autopilot-model";

/**
 * Which past months an owner can open in the monthly report, as a leading competitor's drop-down of past reports does. Pure: the caller passes
 * the last complete month, the date of the first scan and the business's time zone.
 */

/** One month that can be opened. `key` is `YYYY-MM`, the value used in the address. */
export type ReportMonth = { readonly key: string; readonly year: number; readonly month: number; readonly label: string };

/** How many months back an owner can go. Google keeps performance numbers for a limited time, so this is a sensible limit. */
export const REPORT_MONTHS_SHOWN = 12;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const monthOf = (index: number): ReportMonth => {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { key: `${year}-${String(month).padStart(2, "0")}`, year, month, label: `${MONTHS[month - 1]} ${year}` };
};

/**
 * The months that can be opened, newest first: the last complete month and up to eleven before it, but never a month before the one
 * the first scan was made in (nothing to show there). Empty when no scan has finished yet.
 */
export function reportMonthOptions(params: {
  readonly lastComplete: { readonly year: number; readonly month: number };
  readonly firstScanAt: Date | null;
  readonly timeZone: string;
}): ReportMonth[] {
  if (params.firstScanAt === null) return [];
  const last = params.lastComplete.year * 12 + (params.lastComplete.month - 1);
  const first = zonedDate(params.firstScanAt, params.timeZone);
  const earliest = first.y * 12 + (first.m - 1);
  const options: ReportMonth[] = [];
  for (let index = last; index > last - REPORT_MONTHS_SHOWN && index >= earliest; index--) options.push(monthOf(index));
  return options;
}

/** The option a `YYYY-MM` value names, or null for anything else (a missing value, a bad one, or a month that cannot be opened). */
export function parseReportMonth(raw: unknown, options: readonly ReportMonth[]): ReportMonth | null {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (typeof text !== "string" || !/^\d{4}-\d{2}$/.test(text)) return null;
  return options.find((option) => option.key === text) ?? null;
}
