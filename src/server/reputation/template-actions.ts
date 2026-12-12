"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  createReplyTemplate,
  deleteReplyTemplate,
} from "@/server/reputation/templates";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

async function requireBusinessId(): Promise<string> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  return workspace.business.id;
}

/**
 * Save a new reply template, then return to templates settings.
 */
export async function createReplyTemplateAction(
  formData: FormData
): Promise<void> {
  const businessId = await requireBusinessId();
  const result = await createReplyTemplate(businessId, {
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
  });
  if ("error" in result) {
    redirect(
      `/account/templates?error=${encodeURIComponent(result.error)}`
    );
  }
  redirect("/account/templates?saved=1");
}

/**
 * Delete a template belonging to the active business.
 */
export async function deleteReplyTemplateAction(
  formData: FormData
): Promise<void> {
  const businessId = await requireBusinessId();
  const id = z.string().trim().min(1).max(64).safeParse(formData.get("templateId"));
  if (!id.success) redirect("/account/templates");
  await deleteReplyTemplate(businessId, id.data);
  redirect("/account/templates");
}
