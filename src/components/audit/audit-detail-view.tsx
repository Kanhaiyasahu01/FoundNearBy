import { redirect } from "next/navigation";
import { AuditReport } from "@/components/audit/audit-report";
import { getAuditForBusiness } from "@/server/audit/access";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";

type AuditDetailViewProps = {
  auditId: string;
};

/**
 * One audit report by id. Unknown or other-tenant ids bounce to /audit so we
 * never leak another business's findings.
 */
export async function AuditDetailView({ auditId }: AuditDetailViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const audit = await getAuditForBusiness(workspace.business.id, auditId);
  if (!audit || audit.status === "RUNNING") {
    redirect("/audit");
  }

  return (
    <AuditReport audit={audit} businessName={workspace.business.name} />
  );
}
