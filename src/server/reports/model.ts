import type { ActionStatus, ActionType } from "@/generated/prisma/enums";
import { zonedDate, zonedWallTimeToUtc } from "@/server/posts/autopilot-model";

/**
 * Report windows the owner can pick (owner, 2026-11-26): Today, Last 7 days, Last 28 days. 28, not 30, so it is
 * the same window Google's own numbers and Home use.
 */
export const REPORT_RANGES = ["today", "7", "28"] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];

/** What the owner reads on each period button. */
export const REPORT_RANGE_LABEL: Record<ReportRange, string> = {
  today: "Today",
  "7": "Last 7 days",
  "28": "Last 28 days",
};

/** The period in a sentence: "today" or "in the last 7 days". */
export function reportRangePhrase(range: ReportRange): string {
  return range === "today" ? "today" : `in the last ${range} days`;
}

/** The days a range covers, or null for Today (which is not a whole number of days back). */
export function reportRangeDays(range: ReportRange): 7 | 28 | null {
  return range === "today" ? null : range === "7" ? 7 : 28;
}

/**
 * Narrow an untrusted query value to a supported range (default 7 days). An old link with `range=30` opens the
 * 28-day report, the nearest window that exists now.
 */
export function parseReportRange(raw: string | string[] | undefined): ReportRange {
  const value = String(Array.isArray(raw) ? raw[0] : raw).trim().toLowerCase();
  if (value === "30") return "28";
  return REPORT_RANGES.find((r) => r === value) ?? "7";
}

/** Start of the window: `days` back from `now` (inclusive). */
export function reportSince(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** The report window and the one right before it (same length), for "compared with". */
export type ReportWindow = { since: Date; priorSince: Date };

/**
 * The window for a range. "Today" is since midnight in the business's own time zone (India for most owners), and
 * is compared with the whole of yesterday; 7 and 28 count back from now, compared with the same number of days
 * before. Pure.
 */
export function reportWindow(range: ReportRange, now: Date, timeZone: string): ReportWindow {
  const days = reportRangeDays(range);
  if (days !== null) return { since: reportSince(days, now), priorSince: reportSince(days * 2, now) };
  const today = zonedDate(now, timeZone);
  const since = zonedWallTimeToUtc(today, 0, timeZone);
  // Midnight of the day before: ask for 00:00 of yesterday's date (never "24 hours earlier", which is wrong on a
  // day the clocks change).
  const yesterday = zonedDate(new Date(since.getTime() - 1), timeZone);
  return { since, priorSince: zonedWallTimeToUtc(yesterday, 0, timeZone) };
}

/** One DB group: how many actions of this shape exist in the window. */
export type ActivityGroup = {
  type: ActionType;
  status: ActionStatus;
  autoApproved: boolean;
  count: number;
};

export type ActivityKey = "replies" | "posts" | "profile" | "photos";

/** Counts for one kind of work, split by how far it really got. */
export type ActivityLine = {
  key: ActivityKey;
  label: string;
  /** Read back from Google (VERIFIED). The only "done" we claim. */
  confirmed: number;
  /** Sent to Google, read-back pending. */
  sent: number;
  /** Approved / running, not sent yet. */
  queued: number;
  /** Drafted, waiting for the owner. */
  waiting: number;
  failed: number;
};

export type ActivityReport = {
  lines: readonly ActivityLine[];
  /** Confirmed or sent work the owner approved by hand. */
  ownerApproved: number;
  /** Confirmed or sent work autopilot approved under the owner's policy. */
  autoApproved: number;
};

const LINES: readonly { key: ActivityKey; label: string; type: ActionType }[] = [
  { key: "replies", label: "Review replies", type: "GBP_REVIEW_REPLY" },
  { key: "posts", label: "Google posts", type: "GBP_LOCAL_POST" },
  { key: "profile", label: "Profile updates", type: "GBP_PROFILE_UPDATE" },
  { key: "photos", label: "Photos", type: "GBP_MEDIA_CREATE" },
];

/**
 * Fold DB groups into the owner-facing report. Pure so the honesty rules are
 * tested: only VERIFIED counts as confirmed, SUBMITTED is "sent", and dismissed
 * work is not shown at all. Autopilot vs owner counts only cover work that
 * reached Google (sent or confirmed).
 */
export function buildActivityReport(
  groups: readonly ActivityGroup[]
): ActivityReport {
  let ownerApproved = 0;
  let autoApproved = 0;

  const lines = LINES.map(({ key, label, type }): ActivityLine => {
    const line: ActivityLine = {
      key,
      label,
      confirmed: 0,
      sent: 0,
      queued: 0,
      waiting: 0,
      failed: 0,
    };
    for (const g of groups) {
      if (g.type !== type) continue;
      switch (g.status) {
        case "VERIFIED":
          line.confirmed += g.count;
          break;
        case "SUBMITTED":
          line.sent += g.count;
          break;
        case "APPROVED":
        case "RUNNING":
          line.queued += g.count;
          break;
        case "AWAITING_APPROVAL":
          line.waiting += g.count;
          break;
        case "FAILED":
          line.failed += g.count;
          break;
        case "DISMISSED":
          break;
      }
      if (g.status === "VERIFIED" || g.status === "SUBMITTED") {
        if (g.autoApproved) autoApproved += g.count;
        else ownerApproved += g.count;
      }
    }
    return line;
  });

  return { lines, ownerApproved, autoApproved };
}

/** True when nothing at all happened in the window (drives the empty state). */
export function isEmptyReport(report: ActivityReport): boolean {
  return report.lines.every(
    (l) => l.confirmed + l.sent + l.queued + l.waiting + l.failed === 0
  );
}
