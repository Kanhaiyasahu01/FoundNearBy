"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { prepareServicesProposal } from "@/server/actions/service-proposal";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * "Write with AI" in the Services section of the Business page: the same proposal as above (the services Google lists
 * for the category, with AI pointing at the ones the owner's own text backs), opened for the owner to tick. When it
 * cannot be made, the owner comes back to that section with the reason instead of landing on Home. Nothing is sent
 * to Google. The business comes from the session, never the form.
 */
export async function prepareServicesFromBusinessAction(): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (!workspace?.business) redirect("/onboarding");

  const result = await prepareServicesProposal(workspace.business.id);
  if (result.ok) redirect(`/actions/${result.actionId}`);
  redirect(`/business?error=${encodeURIComponent(result.error)}#business-services`);
}

/**
 * "Prepare for my approval" on Home: build the "choose the services you offer" proposal now (the same one the weekly
 * run prepares) and open it. Nothing is sent to Google: the owner ticks the services they really offer and approves
 * there. The AI call (when switched on) counts against the business's daily limit, and an open proposal is reused, so
 * tapping again never makes a second one. The business comes from the session, never the form.
 */
export async function prepareServicesNowAction(): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (!workspace?.business) redirect("/onboarding");

  const result = await prepareServicesProposal(workspace.business.id);
  // Not possible (Google is not connected or verified, or it lists nothing more): Home explains the state itself.
  redirect(result.ok ? `/actions/${result.actionId}` : "/dashboard");
}
