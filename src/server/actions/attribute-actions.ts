"use server";

import { redirect } from "next/navigation";
import { parseAttributeAnswers } from "@/server/actions/attribute-form";
import { serializeSuggestionParam } from "@/server/actions/attribute-suggest";
import { suggestAttributesForBusiness } from "@/server/actions/attribute-suggestions";
import { proposeAttributeChange } from "@/server/actions/attribute-proposal";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

function backWithError(message: string): never {
  redirect(`/business?attrError=${encodeURIComponent(message)}#google-attributes`);
}

/**
 * "Suggest with AI": asks for attributes the owner's own profile text supports, then
 * goes back to the card with them filled in for the owner to check. Sends and saves
 * nothing. The business comes from the session.
 */
export async function suggestAttributesAction(): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const result = await suggestAttributesForBusiness(business.id);
  if (!result.ok) backWithError(result.error);
  redirect(
    `/business?ai=${encodeURIComponent(serializeSuggestionParam(result.suggestions))}#google-attributes`
  );
}

/**
 * The owner saved their answers on the attributes card. Nothing is sent to
 * Google here: the answers become ONE awaiting-approval action the owner
 * confirms next (ADR 0030, ADR 0027). The business comes from the session;
 * every answer is checked again against Google's own list for the category.
 */
export async function proposeAttributeChangeAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const answers = parseAttributeAnswers(formData);
  if (!answers.ok) backWithError(answers.error);

  const result = await proposeAttributeChange(business.id, answers.changes);
  if (!result.ok) backWithError(result.error);
  redirect(`/actions/${result.actionId}`);
}
