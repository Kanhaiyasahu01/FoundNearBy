"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { proposePlaceActionLink } from "@/server/placeactions/propose";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * The owner entered a booking or ordering link on the Business page. Nothing is sent to Google here: the
 * request is checked against what Google offers this listing, then becomes ONE awaiting-approval action
 * the owner confirms next (ADR 0027). The business comes from the session; the form carries only the
 * link type and address, and both are checked again.
 */
export async function proposePlaceActionLinkAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const result = await proposePlaceActionLink(business.id, {
    placeActionType: formData.get("placeActionType"),
    uri: formData.get("uri"),
  });
  if (!result.ok) {
    redirect(`/business?linkError=${encodeURIComponent(result.error)}#google-links`);
  }
  redirect(`/actions/${result.actionId}`);
}
