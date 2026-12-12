"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { clearActiveBusinessCookie } from "@/server/business/active-business";
import { canResetBusiness, isResetConfirmed } from "@/server/business/reset-policy";
import { resetBusiness } from "@/server/business/reset";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * Test and demo tool: "Disconnect and start over". Deletes the ACTIVE business's FoundNearBy data and,
 * when no other business is left on the account, withdraws FoundNearBy's Google access, so the next
 * connect is a true first-time import (fresh read from Google, first audit, first check).
 *
 * The real Google listing is never touched: the only thing sent to Google is the token revocation
 * (FoundNearBy's own access), exactly like Disconnect. Allowed outside production for everyone, and in
 * production only for the emails in `DEV_RESET_EMAILS`. The gate, the typed confirmation and the
 * business all come from the server (session and form), never from what the page showed.
 */
export async function resetBusinessAction(formData: FormData): Promise<void> {
  const user = await requireRole(BUSINESS_ROLES);
  // Hidden, not "forbidden": a caller who may not use the tool just lands back on Account.
  if (!canResetBusiness(user.email)) redirect("/account");

  if (!isResetConfirmed(formData.get("confirm"))) redirect("/account?reset=confirm");

  const workspace = await getWorkspace();
  if (!workspace?.business) redirect("/onboarding");

  const result = await resetBusiness({
    organizationId: workspace.organizationId,
    businessId: workspace.business.id,
  });
  if (!result.ok) redirect("/account");

  // Google access is per account, not per business: only withdraw it when nothing else uses it.
  const provider = getGbpProvider();
  if (provider && !result.othersRemain) {
    try {
      await provider.disconnect({ organizationId: workspace.organizationId });
    } catch (error) {
      if (!(error instanceof GbpError)) throw error;
      // The business is already gone; a failed revoke only means the grant stays until Disconnect.
      console.error("reset: Google revoke failed", { provider: provider.id, error: error.name });
    }
  }

  await clearActiveBusinessCookie();
  redirect("/onboarding");
}
