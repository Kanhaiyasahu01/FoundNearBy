"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { parsePostAutopilotForm } from "@/server/posts/autopilot-model";
import { queuePostAutopilot } from "@/server/posts/autopilot-schedule";
import { savePostAutopilot } from "@/server/posts/autopilot-store";

/**
 * Owner saves the auto-post schedule. The business comes from the session
 * (never the form) and turning it on requires a backend that can post, so the
 * switch can't promise something the connection can't do. Saving queues one
 * top-up right away (deduped per minute); sending without approval is a
 * separate consent on the automation toggles, not part of this form.
 */
export async function savePostAutopilotAction(
  formData: FormData
): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const parsed = parsePostAutopilotForm(formData);
  if (!parsed.ok) {
    redirect(`/automation?error=${encodeURIComponent(parsed.error)}`);
  }
  if (
    parsed.config.enabled &&
    getGbpProvider()?.capabilities().posts !== "supported"
  ) {
    redirect(
      `/automation?error=${encodeURIComponent("This Google connection can't publish posts yet")}`
    );
  }

  await savePostAutopilot(workspace.business.id, parsed.config);
  await queuePostAutopilot(workspace.business.id, "saved");
  redirect("/automation?saved=1");
}
