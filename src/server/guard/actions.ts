"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import {
  acknowledgeAllListingChanges,
  acknowledgeListingChange,
} from "@/server/guard/changes";
import { keepListingChange } from "@/server/guard/keep";
import { addBackServices, restoreCategoriesChange } from "@/server/guard/restore";
import { GUARD_FIELDS } from "@/server/guard/snapshot";
import { setFieldIgnored } from "@/server/guard/watch";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;
const idSchema = z.string().trim().min(1).max(64);
const BACK = "/tools/changes";

/** The signed-in owner's active business, from the session, never from the form. */
async function requireBusinessId(): Promise<string> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");
  return business.id;
}

/** "Got it" on one change. It only marks the change as seen; nothing is sent to Google. */
export async function acknowledgeChangeAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const id = idSchema.safeParse(formData.get("changeId"));
  if (id.success) await acknowledgeListingChange(businessId, id.data);
  redirect(BACK);
}

/**
 * "Keep this change": copy Google's new phone, website or description into the
 * owner's own profile. Nothing is sent to Google. The business comes from the
 * session; the change id is looked up inside that business.
 */
export async function keepChangeAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const id = idSchema.safeParse(formData.get("changeId"));
  if (!id.success) redirect(BACK);
  const result = await keepListingChange(businessId, id.data);
  redirect(
    result.ok ? `${BACK}?kept=1` : `${BACK}?error=${encodeURIComponent(result.error)}`
  );
}

/**
 * "Put categories back": creates an awaiting-approval action that undoes this
 * outside categories change, then opens it for the owner to review. Nothing is
 * sent to Google here. The business comes from the session.
 */
export async function restoreCategoriesAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const id = idSchema.safeParse(formData.get("changeId"));
  if (!id.success) redirect(BACK);
  const result = await restoreCategoriesChange(businessId, id.data);
  redirect(
    result.ok ? `/actions/${result.actionId}` : `${BACK}?error=${encodeURIComponent(result.error)}`
  );
}

/**
 * "Add back to my profile": copies the services an outside change removed from
 * Google into the owner's profile; the next check then proposes adding them to
 * Google for approval. Nothing is sent to Google here.
 */
export async function addBackServicesAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const id = idSchema.safeParse(formData.get("changeId"));
  if (!id.success) redirect(BACK);
  const result = await addBackServices(businessId, id.data);
  redirect(
    result.ok
      ? `${BACK}?added=${result.added}&already=${result.alreadyInProfile}&skipped=${result.skipped}`
      : `${BACK}?error=${encodeURIComponent(result.error)}`
  );
}

const fieldSchema = z.enum(GUARD_FIELDS);

/**
 * Watch or ignore one listing field. Ignoring only stops alerts: changes are still
 * recorded as seen, detection still keeps the profile in sync, and nothing is sent
 * to Google. The business comes from the session; the field is checked against the
 * watched list.
 */
export async function setFieldWatchAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const field = fieldSchema.safeParse(formData.get("field"));
  const watch = formData.get("watch");
  if (field.success && (watch === "1" || watch === "0")) {
    await setFieldIgnored(businessId, field.data, watch === "0");
  }
  redirect(`${BACK}#watch`);
}

/** "Got it" on everything waiting. Marks changes as seen only. */
export async function acknowledgeAllChangesAction(): Promise<void> {
  const businessId = await requireBusinessId();
  await acknowledgeAllListingChanges(businessId);
  redirect(BACK);
}
