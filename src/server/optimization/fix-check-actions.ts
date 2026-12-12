"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { requestFixCheck } from "@/server/optimization/fix-check";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/** The only pages this can send the owner back to (never a path taken from the form as is). */
const RETURN_PATHS = ["/dashboard", "/tools/score", "/findings"] as const;

const formSchema = z.object({
  ruleId: z.string().trim().min(1).max(60),
  returnTo: z.enum(RETURN_PATHS).catch("/dashboard"),
});

/**
 * "I've done this" on a fix made on Google. Schedules a re-check for when Google can show the change (about 10
 * minutes), then returns to the page the owner was on, where the fix now says when it will be checked. The business
 * comes from the session, and the fix id is checked against the stored scan, so a forged id does nothing.
 */
export async function markFixDoneAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const parsed = formSchema.safeParse({ ruleId: formData.get("ruleId"), returnTo: formData.get("returnTo") });
  const workspace = await getWorkspace();
  if (!workspace?.business) redirect("/onboarding");

  if (parsed.success) {
    await requestFixCheck({ businessId: workspace.business.id, ruleId: parsed.data.ruleId });
  }
  redirect(parsed.success ? parsed.data.returnTo : "/dashboard");
}
