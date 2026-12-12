"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";
import { PILOT_DAILY_JOB } from "@/server/pilot/daily-job";

/**
 * Owner-triggered Pilot check (same job as the daily cron). Deduped per hour.
 */
export async function runPilotNowAction(): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const businessId = workspace.business.id;
  const hour = new Date().toISOString().slice(0, 13);
  await enqueueJob({
    type: PILOT_DAILY_JOB,
    payload: { businessId },
    idempotencyKey: `${PILOT_DAILY_JOB}:${businessId}:manual:${hour}`,
    maxAttempts: 3,
  });
  kickJobs();
  redirect("/automation?pilot=1");
}
