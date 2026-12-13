"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { AUTOMATION_CARD_COOKIE } from "@/server/improvements/first-run";
import { AUTOMATION_KEYS, type AutomationKey } from "@/server/improvements/first-run-model";
import { loadProfileImprovements, saveProfileImprovements } from "@/server/improvements/settings-store";
import { kickJobs } from "@/server/jobs/kick";
import { enqueueJob } from "@/server/jobs/store";
import { PILOT_DAILY_JOB } from "@/server/pilot/daily-job";
import { queuePostAutopilot } from "@/server/posts/autopilot-schedule";
import { loadPostAutopilot, savePostAutopilot } from "@/server/posts/autopilot-store";
import { withHighStarsAuto } from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { parseWebsiteSuggestions } from "@/server/website/settings-model";

const keySchema = z.enum(AUTOMATION_KEYS);

/** The signed-in owner's business, from the session only. */
async function ownerBusinessId(): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  return workspace.business.id;
}

/** Turn one automation on or off, keeping its other settings. */
async function setAutomation(businessId: string, key: AutomationKey, on: boolean): Promise<void> {
  if (key === "replies") {
    const rules = await loadReviewReplyRules(businessId);
    await prisma.business.update({
      where: { id: businessId },
      data: { reviewReplyRules: withHighStarsAuto(rules, on, new Date()) },
    });
  } else if (key === "promos") {
    await prisma.business.update({ where: { id: businessId }, data: { promoSuggestions: on } });
  } else if (key === "posts") {
    const canPost = getGbpProvider()?.capabilities().posts === "supported";
    const { config } = await loadPostAutopilot(businessId);
    await savePostAutopilot(businessId, { ...config, enabled: on && canPost });
    if (on && canPost) await queuePostAutopilot(businessId, "saved");
  } else if (key === "improvements") {
    const config = await loadProfileImprovements(businessId);
    await saveProfileImprovements(businessId, { ...config, enabled: on });
  } else {
    const row = await prisma.business.findUnique({ where: { id: businessId }, select: { websiteSuggestions: true } });
    await prisma.business.update({
      where: { id: businessId },
      data: { websiteSuggestions: { ...parseWebsiteSuggestions(row?.websiteSuggestions), enabled: on } },
    });
  }
}

/** Queue a check right away, so the first items appear in about a minute. */
async function queueCheck(businessId: string): Promise<void> {
  const hour = new Date().toISOString().slice(0, 13);
  await enqueueJob({
    type: PILOT_DAILY_JOB,
    payload: { businessId },
    idempotencyKey: `${PILOT_DAILY_JOB}:${businessId}:first-run:${hour}`,
    maxAttempts: 3,
  });
  kickJobs();
}

/**
 * The owner flips one switch. This tap is their recorded choice. Posts and profile changes still wait
 * for approval (ADR 0027); 4-5 star replies send by themselves only while their switch is on (ADR 0029).
 */
export async function setAutomationAction(formData: FormData): Promise<void> {
  const businessId = await ownerBusinessId();
  const key = keySchema.safeParse(formData.get("key"));
  if (!key.success) return;
  const on = formData.get("on") === "true";
  await setAutomation(businessId, key.data, on);
  if (on && key.data === "improvements") await queueCheck(businessId);
  refresh();
}

/** The owner taps "Enable all": every switch on. */
export async function enableAllAutomationsAction(): Promise<void> {
  const businessId = await ownerBusinessId();
  for (const key of AUTOMATION_KEYS) await setAutomation(businessId, key, true);
  await queueCheck(businessId);
  refresh();
}

/** "Done" or "Not now": close the card. The switches stay as they are and live on the Automation page. */
export async function closeAutomationCardAction(): Promise<void> {
  const businessId = await ownerBusinessId();
  (await cookies()).set(AUTOMATION_CARD_COOKIE, businessId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  refresh();
}
