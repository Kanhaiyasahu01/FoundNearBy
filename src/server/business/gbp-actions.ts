"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { markGoogleListingsDisconnected } from "@/server/business/gbp-disconnect";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * Account: withdraw the owner's Google access. The workspace comes from the
 * server session (no client-sent id), the provider revokes the grant where its
 * backend can and always forgets it locally, and the linked listing stops
 * showing as connected. The imported business details stay: they are the
 * owner's canonical profile, not a copy that disappears with the link.
 */
export async function disconnectGoogleAction(): Promise<void> {
  await requireRole(BUSINESS_ROLES);

  const provider = getGbpProvider();
  const workspace = await getWorkspace();
  if (!provider || !workspace) redirect("/account");

  try {
    await provider.disconnect({ organizationId: workspace.organizationId });
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    console.error("GBP disconnect failed", { provider: provider.id, error: error.name });
    redirect("/account");
  }

  await markGoogleListingsDisconnected({
    organizationId: workspace.organizationId,
    provider: provider.id,
  });
  redirect("/account");
}
