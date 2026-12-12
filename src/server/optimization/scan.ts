import "server-only";

import { prisma } from "@/lib/prisma";
import { logExpectedFailure } from "@/lib/safe-log";
import { buildStoredScan, parseStoredScan, type StoredScan } from "@/server/optimization/rules";
import { gatherScanInputs } from "@/server/optimization/scan-inputs";
import { recordWeek } from "@/server/optimization/weekly-plan";
import { loadWeeklyPlan } from "@/server/optimization/weekly-plan-load";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

/** The stored scan for a business, or null before the first one. A cheap read, safe in a page. */
export async function loadStoredScan(businessId: string): Promise<StoredScan | null> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { optimizationScan: true },
  });
  return parseStoredScan(row?.optimizationScan);
}

/**
 * Scan one business and store the result. Run it from the worker (the daily check, the check
 * after a change is confirmed, and "Check again"), never in a page render: it reads Google.
 * A failure is logged and swallowed, because a scan must never fail the job that ran it.
 */
export async function runOptimizationScan(businessId: string): Promise<StoredScan | null> {
  try {
    const inputs = await gatherScanInputs(businessId);
    if (!inputs) return null;
    const previous = await loadStoredScan(businessId);
    const scan = buildStoredScan(inputs, previous);

    // Record this week's weekly plan, using the SAME week and the same facts Home reads, so a
    // week is never done here and not done there. A locked week (listing not verified) records
    // nothing, so it is never counted as a miss.
    const { config } = await loadPostAutopilot(businessId);
    const { plan, weekKey } = await loadWeeklyPlan(businessId, scan, inputs.now, config.timeZone, 0);
    if (plan.state === "active") scan.stats.weeks = recordWeek(scan.stats.weeks, weekKey, plan.done);

    await prisma.business.update({
      where: { id: businessId },
      data: { optimizationScan: scan, optimizationScanAt: new Date(scan.scannedAt) },
    });
    return scan;
  } catch (error) {
    logExpectedFailure("optimization scan failed", error);
    return null;
  }
}
