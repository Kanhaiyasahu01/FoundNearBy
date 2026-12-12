import "server-only";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { queueVisibilityAudit } from "@/server/audit/job";
import { loadBusinessSnapshot } from "@/server/business/access";
import { isStarterComplete } from "@/server/business/progress";
import { runDueJobs } from "@/server/jobs/kick";

/**
 * The `profile.ready` event: a business just reached STARTER_COMPLETE (manual
 * or Google import). Its only consumer today is the first free audit, so the
 * owner sees value in the first session.
 *
 * Runs after the response is sent (`after`) so finishing onboarding is never
 * slowed by the audit, and is skipped when an audit already exists so a repeat
 * save cannot create duplicates. A failure is logged — the owner can still run
 * the audit manually from the dashboard.
 */
export function emitProfileReady(businessId: string): void {
  after(async () => {
    try {
      const existing = await prisma.visibilityAudit.findFirst({
        where: { businessId },
        select: { id: true },
      });
      if (existing) return;

      const business = await loadBusinessSnapshot(businessId);
      if (!business || !isStarterComplete(business)) return;

      await queueVisibilityAudit(business);
      // Already after the response: run the job right here rather than wait for cron.
      await runDueJobs();
    } catch (error) {
      console.error("profile.ready: first audit failed", { businessId, error });
    }
  });
}
