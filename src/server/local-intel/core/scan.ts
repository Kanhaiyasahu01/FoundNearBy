import { SCAN_JOB } from "../config/scan-settings";
import type { PointState } from "../ports/domain";

/**
 * The life of a scan, as pure rules: which statuses are final, when every point is accounted for, how long to wait before
 * looking again, and what a point's correlation key is. No database, no clock: callers pass the times in.
 */

/** How far a point has got through submitting. `submitting` means claimed but not yet recorded. */
export const SUBMISSIONS = ["pending", "submitting", "submitted", "rejected", "unknown"] as const;
/** One of {@link SUBMISSIONS}. */
export type Submission = (typeof SUBMISSIONS)[number];

/** Every state a run can be in (rule 28). */
export const RUN_STATUSES = ["QUEUED", "SUBMITTING", "COLLECTING", "SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"] as const;
/** One of {@link RUN_STATUSES}. */
export type RunStatus = (typeof RUN_STATUSES)[number];

const TERMINAL: readonly RunStatus[] = ["SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"];
/** The statuses in which a run still has work to do. */
export const ACTIVE_RUN_STATUSES = RUN_STATUSES.filter((s) => !TERMINAL.includes(s));

/** True once a run is finished and will not change again. */
export function isTerminalStatus(status: string): boolean {
  return (TERMINAL as readonly string[]).includes(status);
}

/** The part of a point that decides whether the run is finished. */
export type PointProgress = { readonly submission: Submission; readonly state: PointState };

/** What the points say about the run. */
export type RunVerdict = "IN_PROGRESS" | "SUCCEEDED" | "PARTIAL" | "FAILED";

/**
 * Whether a run is finished and how it went. It is in progress while any point still has no answer (state pending): it
 * waits to be submitted, is being submitted, or waits for its result. A point that failed is settled whatever its
 * submission status, so a scan stopped before anything was bought can close. Once every point is settled: all scored is
 * SUCCEEDED, some scored is PARTIAL (kept and shown as partial), none scored is FAILED. A run with no points failed.
 */
export function decideRunVerdict(points: readonly PointProgress[]): RunVerdict {
  if (points.length === 0) return "FAILED";
  if (points.some((p) => p.state === "pending")) return "IN_PROGRESS";
  const scored = points.filter((p) => p.state === "ok").length;
  if (scored === points.length) return "SUCCEEDED";
  return scored > 0 ? "PARTIAL" : "FAILED";
}

/** How long to wait before looking again: soon the first time, then steadily. */
export function pollDelayMs(round: number): number {
  return round <= 0 ? SCAN_JOB.firstPollMs : SCAN_JOB.laterPollMs;
}

/**
 * True once a run has been working longer than we are willing to wait. `since` is when it started working, not when it was created:
 * a scan can be created and then held until the business opens, and that wait must not count against it.
 */
export function isPastGiveUp(since: Date, now: Date): boolean {
  return now.getTime() - since.getTime() > SCAN_JOB.giveUpMs;
}

const KEYWORD_SLUG_CHARS = 40;

/**
 * The correlation key for one point: `runId:keyword:row:col`, with the keyword shortened to a safe slug so the key always
 * fits the provider's limit. It is unique within a run, and it is how an answer is matched back to its point. It is not
 * de-duplication (rule 27): the database's unique key on the point is.
 */
export function correlationKey(runId: string, keyword: string, row: number, col: number): string {
  const slug = keyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, KEYWORD_SLUG_CHARS);
  return `${runId}:${slug}:${row}:${col}`;
}
