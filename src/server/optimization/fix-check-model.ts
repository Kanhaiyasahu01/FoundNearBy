import type { HomeTask } from "@/server/optimization/home-model";

/**
 * "I've done this": the owner fixed something on Google themselves and wants FoundNearBy to look again. Google
 * takes about 10 minutes to show a change, so the re-check is SCHEDULED for then (never run right away), and the
 * fix shows what is going on instead of silently staying. Pure: no database, no clock of its own.
 */

/** The fixes the owner makes on Google; in-app fixes already go through approval and a read-back. */
const FIXED_ON_GOOGLE_KINDS: readonly HomeTask["fixKind"][] = ["edit_on_google", "write_description"];

/** Whether a task gets the button: a fix made on Google (not a waiting draft, not an in-app fix). */
export function canMarkDone(task: Pick<HomeTask, "external" | "fixKind">): boolean {
  return task.external && FIXED_ON_GOOGLE_KINDS.includes(task.fixKind);
}

/** What one fix shows. Dates are ISO strings so the state can cross from the server to a screen as it is. */
export type FixCheckState =
  /** Nothing asked yet: show the button. */
  | { kind: "none" }
  /** A re-check is on its way (or running now): show when, no button. */
  | { kind: "checking"; checkAt: string; due: boolean }
  /** The re-check ran and Google still shows the problem: say so, and offer the button again. */
  | { kind: "still_failing"; checkedAt: string };

/**
 * The state of one fix. `row` is the stored request (or null), `scannedAt` when the last full check finished
 * (ISO, or null before the first), `now` the current time.
 * - before `checkAt`: checking, not due yet;
 * - at or after `checkAt` and no check has finished since: still checking, now due;
 * - a check finished at or after `checkAt` and the fix is still on the list: Google still shows it.
 */
export function fixCheckState(
  row: { checkAt: Date } | null | undefined,
  scannedAt: string | null,
  now: Date
): FixCheckState {
  if (!row) return { kind: "none" };
  const checkAt = row.checkAt.getTime();
  if (now.getTime() < checkAt) return { kind: "checking", checkAt: row.checkAt.toISOString(), due: false };

  const scanned = scannedAt ? new Date(scannedAt).getTime() : Number.NaN;
  if (Number.isFinite(scanned) && scanned >= checkAt) {
    return { kind: "still_failing", checkedAt: new Date(scanned).toISOString() };
  }
  return { kind: "checking", checkAt: row.checkAt.toISOString(), due: true };
}

/** One state per failing fix that has a stored request; fixes with none are simply absent. Pure. */
export function fixCheckStates(
  rows: readonly { ruleId: string; checkAt: Date }[],
  scannedAt: string | null,
  now: Date
): Record<string, FixCheckState> {
  const states: Record<string, FixCheckState> = {};
  for (const row of rows) states[row.ruleId] = fixCheckState(row, scannedAt, now);
  return states;
}

/** How long a stored request is kept at most. Older ones are dropped even if the fix still fails. */
export const FIX_CHECK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Which stored requests to delete after a scan: those whose fix no longer fails (it worked, or the rule is not
 * checked any more), and those older than a day. Pure.
 */
export function staleFixChecks(
  rows: readonly { ruleId: string; requestedAt: Date }[],
  failingRuleIds: ReadonlySet<string>,
  now: Date
): string[] {
  return rows
    .filter((row) => !failingRuleIds.has(row.ruleId) || now.getTime() - row.requestedAt.getTime() > FIX_CHECK_MAX_AGE_MS)
    .map((row) => row.ruleId);
}

/** "10:42" in India, for "we'll check around 10:42". Pure, so the screen and the tests agree. */
export function clockLabel(iso: string, timeZone = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
