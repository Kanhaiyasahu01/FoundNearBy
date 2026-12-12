import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { loadGbpTarget, resolveGbp } from "@/server/actions/gbp-target";
import { GbpError } from "@/server/channels/gbp/errors";
import { isTestBackendExternalId } from "@/server/channels/gbp/connection";
import { googleAccess } from "@/server/channels/gbp/google-access";
import {
  PLACE_ACTION_LABEL,
  findSameLink,
  isOffered,
} from "@/server/placeactions/model";
import { placeActionKey, placeActionPayloadSchema } from "@/server/placeactions/payload";

export type ProposePlaceActionResult =
  | { ok: true; actionId: string }
  | { ok: false; error: string };

/**
 * The owner asked to add a booking or ordering link. Nothing is sent to Google here: this checks the
 * request fresh against Google (the listing must be offered that link type right now, and must not
 * already have the link), then creates ONE awaiting-approval action the owner confirms (ADR 0027).
 * The business comes from the session; the form is never trusted for the type or the address.
 */
export async function proposePlaceActionLink(
  businessId: string,
  input: { placeActionType: unknown; uri: unknown }
): Promise<ProposePlaceActionResult> {
  const parsed = placeActionPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the link and try again." };
  }
  const { placeActionType, uri } = parsed.data;

  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const access = await googleAccess(businessId);
  if (!access.allowed) return { ok: false, error: access.reason };

  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready || ready.provider.capabilities().placeActions !== "supported") {
    return { ok: false, error: "This Google connection cannot add booking or ordering links." };
  }

  const owner = { organizationId: target.organizationId };
  let offered;
  let links;
  try {
    [offered, links] = await Promise.all([
      ready.provider.listPlaceActionTypes(owner, ready.resourceName),
      ready.provider.listPlaceActionLinks(owner, ready.resourceName),
    ]);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }
  if (!isOffered(offered, placeActionType)) {
    return {
      ok: false,
      error: `Google does not offer a "${PLACE_ACTION_LABEL[placeActionType]}" link for your Google profile.`,
    };
  }
  if (findSameLink(links, { placeActionType, uri })) {
    return { ok: false, error: "That link is already on your Google profile." };
  }

  const key = placeActionKey(businessId, placeActionType, uri);
  const actionId = await prisma.$transaction(async (tx) => {
    const recommendation = await tx.recommendation.upsert({
      where: { businessId_key: { businessId, key } },
      create: {
        businessId,
        key,
        title: `Add a "${PLACE_ACTION_LABEL[placeActionType]}" link`,
        detail: uri.slice(0, 280),
        severity: "LOW",
        status: "OPEN",
        evidenceLevel: isTestBackendExternalId(target.externalRef) ? "CANONICAL" : "CONNECTED",
      },
      update: { status: "OPEN" },
      select: { id: true },
    });

    const existing = await tx.action.findUnique({
      where: { idempotencyKey: key },
      select: { id: true, status: true },
    });
    if (existing) {
      // A double tap, or the same link asked for again: open what is already waiting.
      if (existing.status === "AWAITING_APPROVAL") return existing.id;
      if (existing.status === "FAILED" || existing.status === "DISMISSED") {
        await tx.action.update({
          where: { id: existing.id },
          data: {
            status: "AWAITING_APPROVAL",
            payload: parsed.data,
            approvedPayload: Prisma.DbNull,
            approvedAt: null,
            approvedById: null,
            lastError: null,
            recommendationId: recommendation.id,
          },
        });
        return existing.id;
      }
      return null;
    }
    const created = await tx.action.create({
      data: {
        businessId,
        recommendationId: recommendation.id,
        type: "GBP_PLACE_ACTION_LINK",
        channel: "GOOGLE_BUSINESS_PROFILE",
        status: "AWAITING_APPROVAL",
        idempotencyKey: key,
        externalRef: target.externalRef,
        payload: parsed.data,
      },
      select: { id: true },
    });
    return created.id;
  });

  if (!actionId) return { ok: false, error: "That link is already being added." };
  return { ok: true, actionId };
}
