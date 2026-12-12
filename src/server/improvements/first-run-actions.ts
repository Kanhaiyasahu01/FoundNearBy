"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { loadShowFirstRun } from "@/server/improvements/first-run";
import { DEFAULT_PROFILE_IMPROVEMENTS } from "@/server/improvements/settings-model";
import { saveProfileImprovements } from "@/server/improvements/settings-store";
import { kickJobs } from "@/server/jobs/kick";
import { enqueueJob } from "@/server/jobs/store";
import { PILOT_DAILY_JOB } from "@/server/pilot/daily-job";
import { DEFAULT_POST_AUTOPILOT } from "@/server/posts/autopilot-model";
import { queuePostAutopilot } from "@/server/posts/autopilot-schedule";
import { savePostAutopilot } from "@/server/posts/autopilot-store";

/** The signed-in owner's business, only while the first-run choice is still open. Otherwise back to Home. */
async function openFirstRunBusinessId(): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  // Already chosen (a second tap, or saved on the Automation page): change nothing.
  if (!(await loadShowFirstRun(workspace.business.id))) redirect("/dashboard");
  return workspace.business.id;
}

/**
 * The owner taps "Turn on": FoundNearBy starts preparing the weekly work. Auto posts (weekly, two
 * ahead) when this Google connection can post, and Profile improvements (weekly, description and
 * attributes). This tap is the owner's recorded choice. Nothing is sent to Google: every post and
 * improvement waits for the owner's approval (ADR 0027). A check is queued right away so the first
 * items appear in about a minute.
 */
export async function startWeeklyWorkAction(): Promise<void> {
  const businessId = await openFirstRunBusinessId();

  await saveProfileImprovements(businessId, { ...DEFAULT_PROFILE_IMPROVEMENTS, enabled: true });
  const canPost = getGbpProvider()?.capabilities().posts === "supported";
  await savePostAutopilot(businessId, { ...DEFAULT_POST_AUTOPILOT, enabled: canPost });
  if (canPost) await queuePostAutopilot(businessId, "saved");

  const hour = new Date().toISOString().slice(0, 13);
  await enqueueJob({
    type: PILOT_DAILY_JOB,
    payload: { businessId },
    idempotencyKey: `${PILOT_DAILY_JOB}:${businessId}:first-run:${hour}`,
    maxAttempts: 3,
  });
  kickJobs();
  redirect("/dashboard?started=1");
}

/**
 * The owner taps "Not now": both automations are saved as off, so the card never returns. They can
 * turn either on later on the Automation page.
 */
export async function skipWeeklyWorkAction(): Promise<void> {
  const businessId = await openFirstRunBusinessId();
  await saveProfileImprovements(businessId, { ...DEFAULT_PROFILE_IMPROVEMENTS, enabled: false });
  await savePostAutopilot(businessId, { ...DEFAULT_POST_AUTOPILOT, enabled: false });
  redirect("/dashboard");
}
