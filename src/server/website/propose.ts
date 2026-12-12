import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  WEBSITE_CONTEXT_VERSION,
  cleanInstructions,
  websiteActionKey,
  websiteDevRunKey,
  websitePayloadSchema,
  websiteRecommendationKey,
  type WebsiteSource,
} from "@/server/website/payload";

export type ProposeWebsiteResult =
  | { ok: true; actionId: string; created: boolean }
  | { ok: false; error: string };

/** The action's `externalRef`: a website is not a Google listing, so it has no provider-prefixed Google target. */
export function websiteExternalRef(businessId: string): string {
  return `website:${businessId}`;
}

/**
 * Create the ONE "Build your website" action of a business. Nothing is built here: it waits for the owner's OK
 * (or is approved at once by the owner's own click, see `approve.ts`). Works without Google connected and on an
 * unverified listing: the website is not a Google feature (ADR 0032), so no Google gate is read.
 *
 * - `agent` and `owner_click` share one key per business, so a re-check or a double tap can never make a second
 *   action. A refused or failed one is reopened; one already being built or built is reported, not repeated.
 * - `dev_tool` (the Tools test tool, off in production) gets its OWN key every run, skips the "already built"
 *   check and every rest, so a tester can run it again and again. It is the same action type and the same job as
 *   the owner's click; only the gates differ.
 */
export async function proposeWebsite(
  businessId: string,
  input: { source: WebsiteSource; instructions?: unknown }
): Promise<ProposeWebsiteResult> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, name: true, websiteSite: { select: { status: true } } },
  });
  if (!business) return { ok: false, error: "We could not find your business." };

  if (input.source !== "dev_tool" && (business.websiteSite?.status === "LIVE" || business.websiteSite?.status === "BUILDING")) {
    return { ok: false, error: business.websiteSite.status === "LIVE" ? "Your website is already live." : "Your website is already being built." };
  }

  const payload = websitePayloadSchema.parse({
    source: input.source,
    instructions: cleanInstructions(input.instructions),
    contextVersion: WEBSITE_CONTEXT_VERSION,
  });
  const key = input.source === "dev_tool" ? websiteDevRunKey(businessId, randomUUID().slice(0, 8)) : websiteActionKey(businessId);

  const outcome = await prisma.$transaction(async (tx) => {
    const recommendation = await tx.recommendation.upsert({
      where: { businessId_key: { businessId, key: websiteRecommendationKey(businessId) } },
      create: {
        businessId,
        key: websiteRecommendationKey(businessId),
        title: `Build your website for ${business.name}`.slice(0, 200),
        detail: "You do not have a website yet. We can build a simple one from your business details.",
        severity: "MEDIUM",
        status: "OPEN",
        // Our own facts about the business, not read from a Google listing.
        evidenceLevel: "CANONICAL",
      },
      update: { status: "OPEN" },
      select: { id: true },
    });

    const existing = await tx.action.findUnique({ where: { idempotencyKey: key }, select: { id: true, status: true } });
    if (existing) {
      // A double tap, or the agent and the owner asking for the same thing: open what is already waiting.
      if (existing.status === "AWAITING_APPROVAL") return { id: existing.id, created: false } as const;
      if (existing.status === "FAILED" || existing.status === "DISMISSED") {
        await tx.action.update({
          where: { id: existing.id },
          data: {
            status: "AWAITING_APPROVAL",
            payload,
            approvedPayload: Prisma.DbNull,
            approvedAt: null,
            approvedById: null,
            lastError: null,
            recommendationId: recommendation.id,
          },
        });
        return { id: existing.id, created: true } as const;
      }
      return null;
    }

    const created = await tx.action.create({
      data: {
        businessId,
        recommendationId: recommendation.id,
        type: "WEBSITE_GENERATE",
        channel: "WEBSITE",
        status: "AWAITING_APPROVAL",
        idempotencyKey: key,
        externalRef: websiteExternalRef(businessId),
        payload,
      },
      select: { id: true },
    });
    return { id: created.id, created: true } as const;
  });

  if (!outcome) return { ok: false, error: "Your website is already being built." };
  return { ok: true, actionId: outcome.id, created: outcome.created };
}
