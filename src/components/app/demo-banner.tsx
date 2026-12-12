import { getWorkspace } from "@/server/business/access";
import { isDemoOrganization } from "@/server/demo/config";

/** Says plainly that a demo workspace shows invented data and that nothing reaches Google. */
export async function DemoBanner() {
  const workspace = await getWorkspace();
  if (!workspace || !isDemoOrganization(workspace.organizationId)) return null;
  return (
    <p role="status" className="mb-4 rounded-2xl bg-brand px-4 py-3 text-sm text-white">
      <strong className="text-lime">Demo business.</strong> The clinic, reviews, numbers and rankings are sample data. Approve
      anything: nothing is sent to Google.
    </p>
  );
}
