import { parseFieldValue } from "@/server/actions/payload";
import type { GuardField } from "@/server/guard/snapshot";

/**
 * The watched fields whose new Google value can be copied into the owner's own
 * profile with "Keep this change". Name and address are not editable in
 * FoundNearBy, and hours, categories and services are structured, so they are
 * reviewed in their own screens instead.
 */
export const KEEPABLE_FIELDS = ["phone", "website", "description"] as const;
export type KeepableField = (typeof KEEPABLE_FIELDS)[number];

/** The profile's own description limit (Google allows 750; the profile form stops at 600). */
const PROFILE_DESCRIPTION_MAX = 600;

/** True when "Keep this change" is offered for this field. */
export function isKeepableField(field: GuardField): field is KeepableField {
  return (KEEPABLE_FIELDS as readonly string[]).includes(field);
}

export type KeepValueResult =
  | { ok: true; field: KeepableField; value: string }
  | { ok: false; error: string };

/**
 * The value to store in the profile for a kept change, validated and normalised
 * with the same rules as the profile form and the Google update path. A change
 * that emptied the field cannot be kept (that would blank the profile), and a
 * description longer than the profile allows is refused with a clear reason
 * rather than cut short. Pure.
 */
export function keepValueFor(
  field: GuardField,
  after: string | null
): KeepValueResult {
  if (!isKeepableField(field)) {
    return { ok: false, error: "This change cannot be copied into your profile." };
  }
  if (after === null || after.trim() === "") {
    return {
      ok: false,
      error: "Google now shows this empty, so there is nothing to keep.",
    };
  }
  if (field === "description" && after.trim().length > PROFILE_DESCRIPTION_MAX) {
    return {
      ok: false,
      error: `The new description is longer than the ${PROFILE_DESCRIPTION_MAX} characters your profile allows. Edit it in your profile instead.`,
    };
  }
  const parsed = parseFieldValue(field, after);
  return parsed.ok
    ? { ok: true, field, value: parsed.value }
    : { ok: false, error: parsed.error };
}
