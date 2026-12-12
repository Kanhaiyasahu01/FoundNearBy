import { z } from "zod";
import type {
  GbpRegularHours,
  GbpWeekday,
} from "@/server/channels/gbp/types";

const weekdaySchema = z.enum([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
]);

const openTimeSchema = z.object({
  hours: z.number().int().min(0).max(23),
  minutes: z.number().int().min(0).max(59),
});

/**
 * A closing time may be 24:00 ("until the end of the day"): that is how Google writes a listing that
 * is open 24 hours (open 00:00, close 24:00). Nothing later than 24:00 exists.
 */
const closeTimeSchema = z
  .object({
    hours: z.number().int().min(0).max(24),
    minutes: z.number().int().min(0).max(59),
  })
  .refine((time) => time.hours < 24 || time.minutes === 0, "24:00 is the latest closing time");

/** Zod for canonical / action-payload hours JSON. */
export const regularHoursSchema = z.object({
  periods: z
    .array(
      z.object({
        openDay: weekdaySchema,
        closeDay: weekdaySchema,
        openTime: openTimeSchema,
        closeTime: closeTimeSchema,
      })
    )
    .min(1)
    .max(21),
});

const DAY_SHORT: Record<GbpWeekday, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

/** Parse unknown JSON (Prisma Json / action string) into domain hours. */
export function parseRegularHours(raw: unknown): GbpRegularHours | null {
  if (raw == null) return null;
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const parsed = regularHoursSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Stable JSON string for action payloads and equality checks. */
export function serializeRegularHours(hours: GbpRegularHours): string {
  return JSON.stringify(regularHoursSchema.parse(hours));
}

/**
 * Can the in-app editor (one opening and closing time per day) show these hours without losing any? False when a
 * day has more than one period (a lunch-break split such as 9 to 13 and 16 to 21) or a period runs past midnight:
 * sending the editor's version would delete those periods from Google, so such hours are changed on Google.
 * No hours at all can be edited. Pure.
 */
export function canEditHoursInApp(hours: GbpRegularHours | null): boolean {
  if (!hours) return true;
  const days = new Set<string>();
  for (const period of hours.periods) {
    if (period.openDay !== period.closeDay) return false;
    if (days.has(period.openDay)) return false;
    days.add(period.openDay);
  }
  return true;
}

/** Compact owner-facing summary, e.g. "Mon 09:00–17:00; Sat 10:00–14:00". */
export function formatRegularHours(hours: GbpRegularHours): string {
  return hours.periods
    .map((p) => {
      const open = `${pad(p.openTime.hours)}:${pad(p.openTime.minutes)}`;
      const close = `${pad(p.closeTime.hours)}:${pad(p.closeTime.minutes)}`;
      const day =
        p.openDay === p.closeDay
          ? DAY_SHORT[p.openDay]
          : `${DAY_SHORT[p.openDay]}–${DAY_SHORT[p.closeDay]}`;
      return `${day} ${open}–${close}`;
    })
    .join("; ");
}

/**
 * Equality for hours: same periods ignoring order of identical entries.
 * Used so detect/verify ignore formatting-only noise.
 */
export function regularHoursKey(hours: GbpRegularHours): string {
  const rows = hours.periods.map(
    (p) =>
      `${p.openDay}|${p.closeDay}|${pad(p.openTime.hours)}:${pad(p.openTime.minutes)}|${pad(p.closeTime.hours)}:${pad(p.closeTime.minutes)}`
  );
  return [...rows].sort().join(",");
}
