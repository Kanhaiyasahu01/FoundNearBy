"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { loadOpenDescriptionActionId, prepareDescription } from "@/server/improvements/weekly";
import { isLlmConfigured } from "@/server/llm/config";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

function backWithError(message: string): never {
  redirect(`/business?error=${encodeURIComponent(message)}#from-google`);
}

/**
 * "Write a better description with AI" on the Business page: prepare a description rewrite now (the same one the
 * weekly run prepares) and open it for the owner's approval. Nothing is sent to Google. An open rewrite is opened
 * instead of making a second one. The business comes from the session, never the form.
 */
export async function prepareDescriptionNowAction(): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const open = await loadOpenDescriptionActionId(business.id);
  if (open) redirect(`/actions/${open}`);

  if (!isLlmConfigured()) backWithError("AI is not switched on here, so the description cannot be written for you.");
  const access = await googleAccess(business.id);
  if (!access.allowed) backWithError(access.reason);

  const made = await prepareDescription(business.id);
  const created = made === "made" ? await loadOpenDescriptionActionId(business.id) : null;
  if (!created) {
    backWithError(
      made === "skipped"
        ? "Your description already reads well, so there is nothing to improve right now."
        : "I could not write a description just now. Try again in a moment."
    );
  }
  redirect(`/actions/${created}`);
}
