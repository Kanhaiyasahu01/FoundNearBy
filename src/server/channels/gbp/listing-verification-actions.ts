"use server";

import { redirect } from "next/navigation";
import { logExpectedFailure } from "@/lib/safe-log";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { GbpNotConnectedError } from "@/server/channels/gbp/errors";
import { refreshListingVerification } from "@/server/channels/gbp/listing-verification";

/**
 * Owner tapped “I've verified — check again”. Re-reads Google and updates
 * ChannelProfile.listingVerification. Soft-fails back to dashboard with a note.
 * Redirects run outside try/catch so Next.js control-flow is not swallowed.
 */
export async function refreshListingVerificationAction(): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  let flash: "still" | "ok" | "error" | "reconnect" = "error";
  try {
    const gate = await refreshListingVerification({
      businessId: workspace.business.id,
      organizationId: workspace.organizationId,
    });
    flash = gate.blocked ? "still" : "ok";
  } catch (error) {
    logExpectedFailure("listing verification refresh failed", error);
    // No stored Google grant (never connected here, revoked, or expired): retrying cannot help,
    // so tell the owner to reconnect instead of "try again in a moment".
    flash = error instanceof GbpNotConnectedError ? "reconnect" : "error";
  }
  redirect(`/dashboard?verify=${flash}`);
}
