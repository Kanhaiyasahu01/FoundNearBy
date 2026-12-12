import "server-only";

import {
  suggestionCandidates,
  profileEvidenceText,
  vetSuggestions,
  type AttributeSuggestion,
} from "@/server/actions/attribute-suggest";
import { effectiveAttributes } from "@/server/actions/attribute-form";
import { loadPendingAttributes } from "@/server/actions/attribute-proposal";
import { loadGbpTarget, resolveGbp } from "@/server/actions/gbp-target";
import { loadBusinessSnapshot } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { suggestAttributeAnswers } from "@/server/gbp-agent/suggest-attributes";
import { isLlmConfigured } from "@/server/llm/config";

/** Suggestion requests one business may make per window: each one is a paid model call. */
const REQUESTS_PER_WINDOW = 5;
const WINDOW_MS = 10 * 60_000;
const requests = new Map<string, number[]>();

/**
 * Best-effort, per-process limit (in memory on purpose: it only has to stop a
 * runaway client, and a restart resetting it is harmless). Records the request
 * when it may go ahead.
 */
export function allowAttributeSuggestion(businessId: string, now = Date.now()): boolean {
  const recent = (requests.get(businessId) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= REQUESTS_PER_WINDOW) {
    requests.set(businessId, recent);
    return false;
  }
  recent.push(now);
  requests.set(businessId, recent);
  return true;
}

export type SuggestAttributesResult =
  | { ok: true; suggestions: AttributeSuggestion[] }
  | { ok: false; error: string };

/**
 * "Suggest with AI" on the attributes card. Reads the listing's allowed and set
 * attributes fresh, asks the AI once which ones the owner's OWN profile text
 * clearly supports, and keeps only answers that pass `vetSuggestions`. It saves
 * and sends nothing: the card fills in the survivors and the owner reviews them
 * and presses "Review changes" like any other change (ADR 0030, ADR 0027). The
 * business comes from the session.
 */
export async function suggestAttributesForBusiness(
  businessId: string
): Promise<SuggestAttributesResult> {
  const business = await loadBusinessSnapshot(businessId);
  if (!business) return { ok: false, error: "Finish setting up your business first." };

  const profileText = profileEvidenceText(business);
  if (!profileText) {
    return {
      ok: false,
      error: "Add a short description or your services to your profile first, so there is something to base suggestions on.",
    };
  }
  if (!isLlmConfigured()) return { ok: false, error: "AI suggestions aren't switched on for this app yet." };

  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const access = await googleAccess(businessId);
  if (!access.allowed) return { ok: false, error: access.reason };
  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready || ready.provider.capabilities().attributes !== "supported") {
    return { ok: false, error: "This Google connection cannot update attributes." };
  }

  if (!allowAttributeSuggestion(businessId)) {
    return { ok: false, error: "That was a lot of suggestions. Wait a few minutes and try again." };
  }

  let metas;
  let current;
  try {
    [metas, current] = await Promise.all([
      ready.provider.listAttributeMetadata({ organizationId: target.organizationId }, ready.resourceName),
      ready.provider.getAttributes({ organizationId: target.organizationId }, ready.resourceName),
    ]);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }

  const effective = effectiveAttributes(current, await loadPendingAttributes(businessId));
  const candidates = suggestionCandidates(metas, effective);
  if (candidates.length === 0) {
    return { ok: false, error: "Every attribute Google offers for your category is already set." };
  }

  const answer = await suggestAttributeAnswers({
    businessId,
    businessName: business.name,
    category: business.category,
    description: business.description,
    services: business.services,
    candidates,
  });
  if (answer.status === "off") return { ok: false, error: "AI suggestions aren't switched on for this app yet." };
  if (answer.status === "error") return { ok: false, error: "Could not suggest right now. Try again in a moment." };

  const suggestions = vetSuggestions(answer.items, { metas, effective, profileText });
  if (suggestions.length === 0) {
    return {
      ok: false,
      error: "Nothing in your profile text clearly matches an attribute. Add more detail to your description, or set them yourself below.",
    };
  }
  return { ok: true, suggestions };
}
