import {
  remoteCurrentForProposal,
  remoteMatches,
  type GbpSuggestion,
  type RemoteContact,
} from "@/server/actions/gbp-diff";
import { GBP_FIELD_LABEL, parseFieldValue } from "@/server/actions/payload";
import { canEditHoursInApp } from "@/server/business/hours";

/**
 * The three details an owner edits in the app (ADR 0042). Name and address are NOT here: they stay on Google,
 * because changing them in the wrong way can get a listing suspended (ADR 0031).
 */
export const IN_APP_FIELDS = ["phone", "website", "hours"] as const;
export type InAppField = (typeof IN_APP_FIELDS)[number];

/** True for a field the owner edits in the app (phone, website, hours); false for anything else. */
export function isInAppField(value: unknown): value is InAppField {
  return typeof value === "string" && (IN_APP_FIELDS as readonly string[]).includes(value);
}

export type ProfileFieldBuild =
  | { ok: true; suggestion: GbpSuggestion }
  | { ok: false; error: string };

/**
 * Turn what the owner typed into ONE awaiting-approval proposal, or say why not. Pure: `remote` is what Google
 * shows right now (a fresh read), so the proposal's "current" is always Google's own, never a stale copy, and an
 * entry Google already shows is refused instead of asking the owner to approve a no-op.
 */
export function buildProfileFieldProposal(
  field: InAppField,
  raw: string,
  remote: RemoteContact
): ProfileFieldBuild {
  const parsed = parseFieldValue(field, raw);
  if (!parsed.ok) {
    // The generic hours message tells the owner to re-run a check, which makes no sense for their own entry.
    return {
      ok: false,
      error:
        field === "hours" ? "Pick at least one day with an opening and a closing time." : parsed.error,
    };
  }
  // The editor holds one opening and closing time per day. Google hours with a split shift or an overnight period
  // would lose those periods when sent, so they are changed on Google (the page offers no editor for them either).
  if (field === "hours" && !canEditHoursInApp(remote.regularHours)) {
    return {
      ok: false,
      error: "Your Google hours have a split shift or run past midnight, so change them on Google to keep every period.",
    };
  }
  if (remoteMatches(field, parsed.value, remote)) {
    return { ok: false, error: `Google already shows that ${GBP_FIELD_LABEL[field].toLowerCase()}.` };
  }

  const current = remoteCurrentForProposal(field, remote);
  const label = GBP_FIELD_LABEL[field].toLowerCase();
  return {
    ok: true,
    suggestion: {
      field,
      value: parsed.value,
      current,
      title: `Update ${label} on Google`,
      detail: current
        ? `You changed your ${label} here. Nothing else on your Google profile changes.`
        : `Your Google profile has no ${label}. This adds the one you entered. Nothing else on your Google profile changes.`,
      // A wrong phone number or hours costs the owner customers, so these stay worth a look before sending.
      severity: field === "phone" ? "HIGH" : "MEDIUM",
    },
  };
}
