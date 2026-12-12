"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { queueVisibilityAudit } from "@/server/audit/job";
import { kickJobs } from "@/server/jobs/kick";

/**
 * Start a review-only visibility audit for the caller's business. Scoring runs
 * as a background job (it fetches the website), so the click returns at once
 * and `/audit` shows progress, then the report. Requires onboarding to be
 * complete so the canonical profile exists.
 */
export async function runVisibilityAuditAction(): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();

  if (needsOnboarding(workspace) || !workspace?.business?.location) {
    redirect("/onboarding");
  }

  await queueVisibilityAudit(workspace.business);
  kickJobs();
  redirect("/audit");
}
