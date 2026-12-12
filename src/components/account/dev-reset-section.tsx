import { DevResetCard } from "@/components/account/dev-reset-card";
import { requireUser } from "@/server/auth/guards";
import { getWorkspace } from "@/server/business/access";
import { isDemoOrganization } from "@/server/demo/config";
import { canResetBusiness } from "@/server/business/reset-policy";

/**
 * The test tool, only for a signed-in owner whose app allows it (not production, or an email in
 * `DEV_RESET_EMAILS`) and who has a business to reset. Renders nothing otherwise. Own Suspense leaf
 * on Account, so the business lookup never delays the profile card.
 */
export async function DevResetSection({ needsConfirm }: { needsConfirm: boolean }) {
  const user = await requireUser();
  if (!canResetBusiness(user.email)) return null;
  const workspace = await getWorkspace();
  if (!workspace?.business || isDemoOrganization(workspace.organizationId)) return null;
  return <DevResetCard businessName={workspace.business.name} needsConfirm={needsConfirm} />;
}
