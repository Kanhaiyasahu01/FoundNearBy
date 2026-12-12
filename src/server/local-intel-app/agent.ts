import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getLatestRun, isScanDue, requestGridScan } from "@/server/local-intel";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { ensureSubjectFromGoogle } from "@/server/local-intel-app/auto-setup";
import { msUntilOpen, parseOpeningHours } from "@/server/local-intel-app/business-hours";
import { enqueueScanStep } from "@/server/local-intel-app/jobs";
import { LOCAL_INTEL_APP_REF, getLocalIntelRuntime } from "@/server/local-intel-app/runtime";

/**
 * The AI agent's part, called from its daily run for one business. If monthly scans are on, it sets the business up from
 * Google when that has not been done, and starts the scan of every keyword that is due this month. The owner does nothing.
 * It never runs while testing (nothing real is spent without a tick and a button), and it does nothing unless
 * `LOCAL_INTEL_AUTO_SCAN=on` in production. A scan that cannot start, for any reason, is skipped quietly until the next day.
 */
export async function queueMapsRanking(businessId: string, now: Date = new Date()): Promise<void> {
  const runtime = getLocalIntelRuntime();
  if (runtime === null || !runtime.agentScans) return;

  const setup = await ensureSubjectFromGoogle(businessId, { force: false });
  if (!setup.ok) return;
  const { subject } = setup;
  const dataSource = runtime.provider.isSandbox ? "sandbox" : "live";

  for (const keyword of subject.keywords) {
    const latest = await getLatestRun(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: businessId, keyword, dataSource });
    // A scan that failed before anything was bought does not count as this month's scan, so it is tried again tomorrow.
    const counted = latest !== null && !(latest.status === "FAILED" && latest.chargedMicroUsd === 0);
    // The owner's chosen day of the month, or the staggered day we picked for them when they have not chosen.
    if (!isScanDue({ now, subjectRef: businessId, lastScanAt: counted ? latest.createdAt : null, preferredDay: subject.scanDay })) continue;

    const result = await requestGridScan(
      {
        db: prisma,
        provider: runtime.provider,
        caps: runtime.caps,
        liveGuard: runtime.liveGuard,
        limits: runtime.limits,
        clock: () => now,
        newId: randomUUID,
      },
      { appRef: LOCAL_INTEL_APP_REF, subject, keyword },
    );
    // Like a leading competitor, scan while the business is open: a scan made at 2 AM can show an open business as invisible. The scan is
    // created now (so this month's scan is counted and its money is set aside) and its first step waits for opening time.
    if (result.ok && !result.reused) await enqueueScanStep(LOCAL_INTEL_APP_REF, result.runId, 0, await openingDelayMs(businessId, now));
  }
}

/**
 * How long until the business is open, from its stored weekly hours and its own time zone. Zero when it is open, and also when the
 * hours are not known (a business that has not set them is scanned at once, never held back for a guess).
 */
async function openingDelayMs(businessId: string, now: Date): Promise<number> {
  const [business, { config }] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { locations: { where: { isPrimary: true }, take: 1, select: { regularHours: true } } } }),
    loadPostAutopilot(businessId),
  ]);
  return msUntilOpen(parseOpeningHours(business?.locations[0]?.regularHours), config.timeZone, now);
}
