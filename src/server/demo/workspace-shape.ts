import type { Workspace } from "@/server/business/access";

/** The workspace of a demo organization before it has a business. */
export function loadWorkspaceForOrganization(organizationId: string): Workspace {
  return { organizationId, business: null, businesses: [] };
}
