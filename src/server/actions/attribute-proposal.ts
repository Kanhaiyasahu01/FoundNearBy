import "server-only";

import { prisma } from "@/lib/prisma";
import {
  buildAttributeProposal,
  type AttributeChange,
} from "@/server/actions/attribute-change";
import {
  parseAttributeValue,
  serializeAttributeValue,
  serializeAttributesCurrent,
  type AttributeValue,
} from "@/server/actions/attribute-payload";
import { recommendationKey } from "@/server/actions/gbp-diff";
import { loadGbpTarget, resolveGbp } from "@/server/actions/gbp-target";
import { gbpActionPayloadSchema } from "@/server/actions/payload";
import { saveSuggestions, suggestionIdempotencyKey } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";

export type ProposeAttributesResult =
  | { ok: true; actionId: string }
  | { ok: false; error: string };

/** Open means the owner's change is still on its way to Google: later saves are built on top of it. */
const OPEN_STATUSES = ["AWAITING_APPROVAL", "APPROVED", "RUNNING"] as const;

/** The owner's newest change that has not gone out yet, if any. */
export async function loadPendingAttributes(businessId: string): Promise<AttributeValue | null> {
  const open = await prisma.action.findFirst({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: { in: [...OPEN_STATUSES] },
      recommendation: { key: recommendationKey("attributes") },
    },
    orderBy: { createdAt: "desc" },
    select: { payload: true, approvedPayload: true, status: true },
  });
  if (!open) return null;
  // Once approved, what will be sent is the frozen approved value, not the proposal.
  const approved = open.approvedPayload as { value?: unknown } | null;
  const raw =
    open.status !== "AWAITING_APPROVAL" && typeof approved?.value === "string"
      ? approved.value
      : (() => {
          const proposal = gbpActionPayloadSchema.safeParse(open.payload);
          return proposal.success ? proposal.data.value : null;
        })();
  return raw ? parseAttributeValue(raw) : null;
}

/**
 * The owner saved attribute changes on their card. Nothing is sent to Google
 * here: this reads the listing's attributes and the ones its category allows
 * fresh, builds the owner's PARTIAL change on top of any change still waiting
 * (so two quick saves can never drop one), and creates an awaiting-approval
 * action the owner confirms (ADR 0030, ADR 0027). The business comes from the
 * session; every part of `changes` is checked here.
 */
export async function proposeAttributeChange(
  businessId: string,
  changes: readonly AttributeChange[]
): Promise<ProposeAttributesResult> {
  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const access = await googleAccess(businessId);
  if (!access.allowed) return { ok: false, error: access.reason };

  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready || ready.provider.capabilities().attributes !== "supported") {
    return { ok: false, error: "This Google connection cannot update attributes." };
  }

  let metas;
  let current;
  try {
    [metas, current] = await Promise.all([
      ready.provider.listAttributeMetadata(
        { organizationId: target.organizationId },
        ready.resourceName
      ),
      ready.provider.getAttributes({ organizationId: target.organizationId }, ready.resourceName),
    ]);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }

  const pending = await loadPendingAttributes(businessId);
  const proposal = buildAttributeProposal({ metas, current, pending, changes });
  if (!proposal.ok) return proposal;

  const suggestion = {
    field: "attributes" as const,
    value: serializeAttributeValue(proposal.value),
    current: serializeAttributesCurrent(proposal.current, proposal.carried),
    title: "Update attributes on Google",
    detail: `${proposal.value.set.length} to set, ${proposal.value.unset.length} to remove. Nothing else on your Google profile changes.`,
    severity: "LOW" as const,
  };
  await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    // Detection never owns attributes, so nothing else is closed out here.
    checkedFields: [],
    suggestions: [suggestion],
  });

  const action = await prisma.action.findUnique({
    where: {
      idempotencyKey: suggestionIdempotencyKey(businessId, target.externalRef, suggestion),
    },
    select: { id: true, businessId: true },
  });
  if (!action || action.businessId !== businessId) {
    return { ok: false, error: "Could not save that change. Try again." };
  }
  return { ok: true, actionId: action.id };
}
