import { z } from "zod";
import { DRAFT_BRIEF_MAX_CHARS } from "@/server/posts/draft-model";

/** How often a new post goes out. */
export const AUTOPILOT_CADENCES = ["weekly", "biweekly", "monthly"] as const;
export type AutopilotCadence = (typeof AUTOPILOT_CADENCES)[number];

/** Owner-facing labels (also used by the settings form). */
export const AUTOPILOT_CADENCE_LABEL: Record<AutopilotCadence, string> = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
};

/**
 * Time zones the owner can pick. A closed list keeps `Intl` lookups on known
 * ids and the UI short; add one here when a market needs it.
 */
export const AUTOPILOT_TIME_ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
] as const;
export type AutopilotTimeZone = (typeof AUTOPILOT_TIME_ZONES)[number];

/** Most posts kept scheduled ahead (each is reviewable and cheap to cancel). */
export const AUTOPILOT_AHEAD_MAX = 4;
/** Pause drafting when this many posts already wait for the owner. */
export const AUTOPILOT_MAX_WAITING = 6;
/** Never schedule a post sooner than this from "now" (time to review it). */
export const AUTOPILOT_MIN_LEAD_MS = 60 * 60 * 1000;

const configSchema = z.object({
  enabled: z.boolean().default(false),
  cadence: z.enum(AUTOPILOT_CADENCES).default("weekly"),
  /** Local hour (0-23) the post goes out. */
  hour: z.number().int().min(0).max(23).default(10),
  timeZone: z.enum(AUTOPILOT_TIME_ZONES).default("Asia/Kolkata"),
  /** How many posts to keep scheduled ahead. */
  ahead: z.number().int().min(1).max(AUTOPILOT_AHEAD_MAX).default(2),
  /** Optional steer for the writer, e.g. "monsoon hair care". */
  brief: z.string().trim().max(DRAFT_BRIEF_MAX_CHARS).nullable().default(null),
});

export type PostAutopilotConfig = z.infer<typeof configSchema>;

/** Off by default: nothing is drafted until the owner opts in. */
export const DEFAULT_POST_AUTOPILOT: PostAutopilotConfig = configSchema.parse({});

/**
 * Parse stored JSON into a complete config. Anything unreadable becomes the
 * defaults (disabled), never a half-enabled schedule.
 */
export function parsePostAutopilot(raw: unknown): PostAutopilotConfig {
  const parsed = configSchema.safeParse(raw);
  return parsed.success ? parsed.data : { ...DEFAULT_POST_AUTOPILOT };
}

/**
 * Read the settings form. Unknown values are rejected (not coerced) so a
 * tampered request cannot store a schedule the UI never offered.
 */
export function parsePostAutopilotForm(
  formData: FormData
): { ok: true; config: PostAutopilotConfig } | { ok: false; error: string } {
  const brief = formData.get("brief");
  const parsed = configSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    cadence: formData.get("cadence"),
    hour: Number(formData.get("hour")),
    timeZone: formData.get("timeZone"),
    ahead: Number(formData.get("ahead")),
    brief:
      typeof brief === "string" && brief.trim()
        ? brief.replace(/\s+/g, " ").trim()
        : null,
  });
  return parsed.success
    ? { ok: true, config: parsed.data }
    : { ok: false, error: "Check the auto-post settings and try again" };
}

/** Local wall-clock offset of `timeZone` at `instant`, in ms (east is positive). */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(instant));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second")
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant at which a zone's wall clock reads `y-m-d hour:00`. */
export function zonedWallTimeToUtc(
  ymd: { y: number; m: number; d: number },
  hour: number,
  timeZone: string
): Date {
  const naive = Date.UTC(ymd.y, ymd.m - 1, ymd.d, hour);
  // Two passes: the offset at the guess can differ from the offset at the
  // answer across a DST change.
  const first = naive - zoneOffsetMs(naive, timeZone);
  return new Date(naive - zoneOffsetMs(first, timeZone));
}

/** The calendar date a UTC instant falls on in `timeZone`. */
export function zonedDate(
  instant: Date,
  timeZone: string
): { y: number; m: number; d: number } {
  const shifted = new Date(instant.getTime() + zoneOffsetMs(instant.getTime(), timeZone));
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
  };
}

type Ymd = { y: number; m: number; d: number };

function addDays(ymd: Ymd, days: number): Ymd {
  const date = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

/** Add one month, clamping to the month's last day (Jan 31 -> Feb 28/29). */
function addMonth(ymd: Ymd): Ymd {
  const first = new Date(Date.UTC(ymd.y, ymd.m, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  return {
    y: first.getUTCFullYear(),
    m: first.getUTCMonth() + 1,
    d: Math.min(ymd.d, last.getUTCDate()),
  };
}

function nextDate(ymd: Ymd, cadence: AutopilotCadence): Ymd {
  if (cadence === "monthly") return addMonth(ymd);
  return addDays(ymd, cadence === "weekly" ? 7 : 14);
}

export type AutopilotState = {
  /** Publish times of posts that are still ahead and not cancelled. */
  scheduledTimes: readonly Date[];
  /** Posts waiting for the owner's approval (any time). */
  waitingCount: number;
};

/**
 * Which publish times the autopilot should fill now. Pure.
 *
 * Keeps `ahead` posts scheduled: it counts the future posts that already exist
 * and adds the missing ones, each one cadence step after the last (or from the
 * next free local `hour` when none exist). So running it twice in a row does
 * nothing the second time, and an owner who deletes a post gets it refilled on
 * the next run. Returns nothing while disabled or while too many posts already
 * wait for approval (no pile-up when the owner is away).
 */
export function planAutopilotSlots(input: {
  config: PostAutopilotConfig;
  state: AutopilotState;
  now: Date;
}): Date[] {
  const { config, state, now } = input;
  if (!config.enabled) return [];
  if (state.waitingCount >= AUTOPILOT_MAX_WAITING) return [];

  const future = state.scheduledTimes
    .filter((t) => t.getTime() > now.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
  const missing = config.ahead - future.length;
  if (missing <= 0) return [];

  const last = future[future.length - 1];
  let day: Ymd;
  if (last) {
    day = nextDate(zonedDate(last, config.timeZone), config.cadence);
  } else {
    day = zonedDate(now, config.timeZone);
    const today = zonedWallTimeToUtc(day, config.hour, config.timeZone);
    if (today.getTime() < now.getTime() + AUTOPILOT_MIN_LEAD_MS) {
      day = addDays(day, 1);
    }
  }

  const slots: Date[] = [];
  for (let i = 0; i < missing; i += 1) {
    slots.push(zonedWallTimeToUtc(day, config.hour, config.timeZone));
    day = nextDate(day, config.cadence);
  }
  return slots;
}
