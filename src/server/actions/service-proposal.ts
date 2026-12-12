import "server-only";

import { prisma } from "@/lib/prisma";
import { loadOpenServicesActionId } from "@/server/actions/open-proposals";
import { serializeServiceValue, serializeServicesCurrent } from "@/server/actions/payload";
import { buildServiceProposal, vetServiceAnswers } from "@/server/actions/service-suggest";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { saveSuggestions, suggestionIdempotencyKey } from "@/server/actions/store";
import { profileEvidenceText } from "@/server/actions/attribute-suggest";
import { loadBusinessSnapshot } from "@/server/business/access";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { suggestServiceAnswers } from "@/server/gbp-agent/suggest-services";
import { isLlmConfigured } from "@/server/llm/config";
import { loadStoredScan } from "@/server/optimization/scan";
import { servicesGap } from "@/server/optimization/startup-insights-model";

export type PrepareServicesResult =
  // `backed` is how many services the owner's own words back (the ones that start ticked).
  | { ok: true; actionId: string; backed: number; offered: number; reused: boolean }
  | { ok: false; error: string };

/**
 * Prepare the "choose the services you offer" proposal for the owner's approval (ADR 0026, ADR 0027). It offers the
 * services Google lists for the business's category that the profile does not show; the AI (when switched on) points
 * only at ones the owner's own text clearly says they offer, and only those start ticked. Everything else is offered
 * unticked. Nothing is sent to Google here: the owner ticks and approves on the proposal. Reads the stored scan only
 * (no Google call); an open proposal is reused, never duplicated. The business comes from the session or the worker.
 */
export async function prepareServicesProposal(businessId: string): Promise<PrepareServicesResult> {
  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const access = await googleAccess(businessId);
  if (!access.allowed) return { ok: false, error: access.reason };

  const existing = await loadOpenServicesActionId(businessId);
  if (existing) return { ok: true, actionId: existing, backed: 0, offered: 0, reused: true };

  const scan = await loadStoredScan(businessId);
  const gap = servicesGap(scan?.stats.serviceMenu);
  if (!gap || gap.missing.length === 0) {
    return { ok: false, error: "Google does not list more services for your category than your profile already shows." };
  }

  const business = await loadBusinessSnapshot(businessId);
  if (!business) return { ok: false, error: "Finish setting up your business first." };

  // The AI only points at services the owner's own words state; without it (or without any such words) the whole
  // list is simply offered unticked.
  const ownerText = profileEvidenceText(business);
  let supported: ReturnType<typeof vetServiceAnswers> = [];
  if (isLlmConfigured() && ownerText) {
    const answer = await suggestServiceAnswers({
      businessId,
      businessName: business.name,
      category: business.category,
      ownerText,
      candidates: gap.missing,
    });
    if (answer.status === "ok") supported = vetServiceAnswers(answer.items, gap.missing, ownerText);
  }

  // No descriptions are written here. They are written later, only for the services the OWNER ticks ("Write
  // descriptions for the ticked services with AI" on the approval screen), so no AI call is spent on a service that
  // is never ticked and no AI text reaches Google for one the owner did not choose.
  const add = buildServiceProposal(gap.missing, supported);
  const suggestion = {
    field: "services" as const,
    value: serializeServiceValue({ add }),
    current: serializeServicesCurrent(scan?.stats.serviceMenu.listed ?? []),
    title: "Choose the services you offer on Google",
    detail:
      supported.length > 0
        ? `${supported.length} come from your own profile text and are ticked. Tick any other service you really offer, then approve.`
        : "Google lists these for your category. Tick only the ones you really offer, then approve.",
    severity: "MEDIUM" as const,
  };
  await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    // Detection never owns this proposal, so nothing else is closed out here.
    checkedFields: [],
    suggestions: [suggestion],
  });

  const action = await prisma.action.findUnique({
    where: { idempotencyKey: suggestionIdempotencyKey(businessId, target.externalRef, suggestion) },
    select: { id: true, businessId: true },
  });
  if (!action || action.businessId !== businessId) return { ok: false, error: "Could not prepare that. Try again." };
  return { ok: true, actionId: action.id, backed: supported.length, offered: add.length, reused: false };
}
