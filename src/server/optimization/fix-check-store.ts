import "server-only";

import { prisma } from "@/lib/prisma";
import { logExpectedFailure } from "@/lib/safe-log";
import { fixCheckStates, staleFixChecks, type FixCheckState } from "@/server/optimization/fix-check-model";

/**
 * Reading and tidying the stored "I've done this" requests. Kept apart from `fix-check.ts` (which queues the
 * re-check job) so the job code can prune after a scan without importing itself in a loop.
 */

/** The fixes the owner asked to re-check, as the state each screen shows. One read plus the stored scan time. */
export async function loadFixCheckStates(
  businessId: string,
  scannedAt: string | null,
  now = new Date()
): Promise<Record<string, FixCheckState>> {
  const rows = await prisma.fixCheck.findMany({ where: { businessId }, select: { ruleId: true, checkAt: true } });
  return fixCheckStates(rows, scannedAt, now);
}

/**
 * What the worker calls right after it stores a scan: the same housekeeping, from the scan itself. Never throws into
 * the scan (a failed cleanup only leaves a note on screen a little longer).
 */
export async function pruneFixChecksAfterScan(
  businessId: string,
  scan: { results: readonly { id: string; status: string }[] } | null
): Promise<void> {
  if (!scan) return;
  try {
    await pruneFixChecks(businessId, new Set(scan.results.filter((r) => r.status === "fail").map((r) => r.id)));
  } catch (error) {
    logExpectedFailure("fix check cleanup failed", error);
  }
}

/**
 * Housekeeping after a scan: drop requests whose fix no longer fails (it worked) and anything older than a day.
 * Called by the worker right after it stores a scan.
 */
export async function pruneFixChecks(businessId: string, failingRuleIds: ReadonlySet<string>, now = new Date()): Promise<void> {
  const rows = await prisma.fixCheck.findMany({ where: { businessId }, select: { ruleId: true, requestedAt: true } });
  const stale = staleFixChecks(rows, failingRuleIds, now);
  if (stale.length > 0) await prisma.fixCheck.deleteMany({ where: { businessId, ruleId: { in: stale } } });
}
