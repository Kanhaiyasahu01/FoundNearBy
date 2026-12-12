"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { prisma } from "@/lib/prisma";
import { approveWebsiteBuild } from "@/server/website/approve";
import { proposeWebsite } from "@/server/website/propose";
import { parseWebsiteSuggestionsForm } from "@/server/website/settings-model";
import { canUseWebsiteTool } from "@/server/website/tool-policy";
import type { WebsiteSource } from "@/server/website/payload";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/** The signed-in user and business, from the session (never the form). Both checks run again here, whatever the page showed. */
async function requireContext() {
  const user = await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  return { userId: user.id, businessId: workspace.business.id };
}

function toolError(message: string): never {
  redirect(`/tools/website?error=${encodeURIComponent(message)}`);
}

/**
 * Start a website build from the Tools test tool: the same action type, approval and job the owner's own click
 * would use, with the gates a tester must not hit (see `proposeWebsite`). Refused in production by the same
 * rule that hides the tile, so removing the tile is never the only protection.
 */
async function startFromTool(formData: FormData, source: Extract<WebsiteSource, "dev_tool" | "owner_click">): Promise<void> {
  if (!canUseWebsiteTool()) redirect("/tools");
  const { userId, businessId } = await requireContext();

  const note = formData.get("instructions");
  const proposed = await proposeWebsite(businessId, { source, instructions: note });
  if (!proposed.ok) toolError(proposed.error);

  // The tester's own tap is the owner's "yes": approve and queue it at once, as the owner's Generate click does.
  const approved = await approveWebsiteBuild({
    actionId: proposed.actionId,
    businessId,
    userId,
    instructions: note,
  });
  if (!approved.ok) toolError(approved.error);
  redirect(`/actions/${proposed.actionId}`);
}

/** Tools test tool: run a build, as many times as the tester likes. */
export async function runWebsiteTestBuildAction(formData: FormData): Promise<void> {
  return startFromTool(formData, "dev_tool");
}

/** Tools test tool: build the way the owner's own "Generate website" click does (one site per business, rests apply). */
export async function generateWebsiteLikeOwnerAction(formData: FormData): Promise<void> {
  return startFromTool(formData, "owner_click");
}

/** Automation card "Website suggestions": save the switch and the wait. Only the settings change; nothing is built. */
export async function saveWebsiteSuggestionsAction(formData: FormData): Promise<void> {
  const { businessId } = await requireContext();
  const parsed = parseWebsiteSuggestionsForm(formData);
  if (!parsed.ok) redirect(`/automation?error=${encodeURIComponent(parsed.error)}#website-suggestions`);
  await prisma.business.update({ where: { id: businessId }, data: { websiteSuggestions: parsed.config } });
  redirect("/automation?saved=1#website-suggestions");
}
