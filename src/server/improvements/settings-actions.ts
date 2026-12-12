"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { parseProfileImprovementsForm } from "@/server/improvements/settings-model";
import { saveProfileImprovements } from "@/server/improvements/settings-store";
import { isLlmConfigured } from "@/server/llm/config";

/**
 * The owner saves the profile-improvements settings. The business comes from the session (never
 * the form), and it cannot be switched on without the AI, so the switch never promises what the app
 * cannot do. Saving changes only the setting: the next daily check (or "Run now" on the Pilot
 * card) prepares the improvements, and every one still waits for the owner's approval (ADR 0027).
 */
export async function saveProfileImprovementsAction(formData: FormData): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const parsed = parseProfileImprovementsForm(formData);
  if (!parsed.ok) redirect(`/automation?error=${encodeURIComponent(parsed.error)}`);
  if (parsed.config.enabled && !isLlmConfigured()) {
    redirect(`/automation?error=${encodeURIComponent("AI writing isn't switched on for this app yet")}`);
  }

  await saveProfileImprovements(workspace.business.id, parsed.config);
  redirect("/automation?saved=1");
}
