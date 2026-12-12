import "server-only";

import { prisma } from "@/lib/prisma";
import { loadGbpTarget, readRemoteContact, resolveGbp } from "@/server/actions/gbp-target";
import {
  buildProfileFieldProposal,
  type InAppField,
} from "@/server/actions/profile-field-build";
import { saveSuggestions, suggestionIdempotencyKey } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";

export type ProposeProfileFieldResult =
  | { ok: true; actionId: string }
  | { ok: false; error: string };

/**
 * The owner typed a new phone number, website or opening hours in the app (ADR 0042). Nothing is sent to Google
 * here: the entry is checked, compared with what Google shows RIGHT NOW (a fresh read), and becomes ONE
 * awaiting-approval action. The owner's "Send to Google" tap on that action is the single approval (ADR 0027),
 * and the usual read-back after the write confirms it landed.
 *
 * The entry is deliberately NOT written to the stored working copy first: that copy is refreshed from Google
 * before every check (ADR 0031), so an unsent edit would be overwritten and the proposal closed out under the
 * owner. `checkedFields` stays empty for the same reason: this proposal belongs to the owner, not to detection.
 */
export async function proposeProfileField(
  businessId: string,
  field: InAppField,
  raw: string
): Promise<ProposeProfileFieldResult> {
  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const access = await googleAccess(businessId);
  if (!access.allowed) return { ok: false, error: access.reason };

  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    return { ok: false, error: "This Google connection cannot update your profile right now." };
  }

  let remote;
  try {
    remote = await readRemoteContact(ready, target.organizationId);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }
  if (!remote) return { ok: false, error: "This listing is no longer on your Google account." };

  const built = buildProfileFieldProposal(field, raw, remote);
  if (!built.ok) return built;

  await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    checkedFields: [],
    suggestions: [built.suggestion],
  });

  const action = await prisma.action.findUnique({
    where: {
      idempotencyKey: suggestionIdempotencyKey(businessId, target.externalRef, built.suggestion),
    },
    select: { id: true, businessId: true },
  });
  if (!action || action.businessId !== businessId) {
    return { ok: false, error: "Could not save that change. Try again." };
  }
  return { ok: true, actionId: action.id };
}
