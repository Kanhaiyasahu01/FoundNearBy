"use server";

import { redirect } from "next/navigation";
import { isInAppField } from "@/server/actions/profile-field-build";
import { proposeProfileField } from "@/server/actions/profile-field-proposal";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/** Longest entry accepted from the form: hours JSON is the biggest, well under this. */
const MAX_ENTRY_LENGTH = 4000;

/**
 * The owner saved a new phone number, website or opening hours on the Business page (ADR 0042). Nothing is sent
 * to Google here: the entry becomes ONE awaiting-approval action and the owner lands on it to confirm. The
 * business comes from the session; the form carries only the field name and the entry, both checked again.
 */
export async function proposeProfileFieldAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const field = formData.get("field");
  // The hours editor posts its JSON as `regularHours`; the other two post `value`.
  const entry = formData.get(field === "hours" ? "regularHours" : "value");
  if (!isInAppField(field) || typeof entry !== "string" || entry.length > MAX_ENTRY_LENGTH) {
    redirect(`/business?contactError=${encodeURIComponent("That change could not be read. Try again.")}#contact-on-google`);
  }

  const result = await proposeProfileField(business.id, field, entry);
  if (!result.ok) {
    redirect(`/business?contactError=${encodeURIComponent(result.error)}&edit=${field}#contact-on-google`);
  }
  redirect(`/actions/${result.actionId}`);
}
