import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  Channel,
  ChannelStatus,
  FactSource,
  OnboardingStatus,
} from "@/generated/prisma/enums";
import type { Workspace } from "@/server/business/access";
import { applyServices } from "@/server/business/onboarding";
import type { ProfileInput } from "@/server/business/schemas";
import {
  formatGbpExternalId,
  isTestBackendExternalId,
} from "@/server/channels/gbp/connection";
import { toListingVerification } from "@/server/channels/gbp/listing-verification";
import type {
  GbpProviderId,
  GbpVerification,
} from "@/server/channels/gbp/types";

export type ImportedProfileResult = {
  businessId: string;
};

/**
 * The Google listing is already linked to another location. Raised when the
 * database's unique `(channel, externalId)` guard fires, which is what makes
 * "one listing, one workspace" hold even when two imports race past the
 * earlier `findLocationsLinkedElsewhere` check.
 */
export class GbpListingAlreadyLinkedError extends Error {
  constructor() {
    super("This Google profile is already linked to another FoundNearBy account");
    this.name = "GbpListingAlreadyLinkedError";
  }
}

/**
 * The active business is already linked to a different real Google listing, so
 * re-pointing it would leave that listing's reviews, actions and history under
 * a business that now belongs to another listing.
 */
export class GbpBusinessLinkedToOtherListingError extends Error {
  constructor() {
    super("This business is already linked to a different Google profile");
    this.name = "GbpBusinessLinkedToOtherListingError";
  }
}

/**
 * Re-linking the active business to another listing is allowed only when it has
 * no Google link yet, holds the same listing, or holds a TEST-backend link
 * (moving from the sandbox to real Google is a legitimate swap). Anything else
 * must be added as a new business instead (ADR 0024).
 */
export function assertRelinkAllowed(
  currentExternalId: string | null | undefined,
  nextExternalId: string
): void {
  if (!currentExternalId || currentExternalId === nextExternalId) return;
  if (isTestBackendExternalId(currentExternalId)) return;
  throw new GbpBusinessLinkedToOtherListingError();
}

type ImportSource = {
  /**
   * `link-active` (default) fills in or re-links the active business.
   * `new-business` always creates another business in the organization and
   * never reads or changes the active one (multi-location, ADR 0024).
   */
  mode?: "link-active" | "new-business";
  provider: GbpProviderId;
  /** Business Information v1 resource name, e.g. `locations/123`. */
  locationResourceName: string;
  /** Google Places placeId when the provider returned one (write-a-review). */
  placeId?: string | null;
  /** Voice-of-merchant status from the provider at import time. */
  verification?: GbpVerification;
};

/**
 * Persist an owner-confirmed Google import in one transaction: the canonical
 * Business + Location + Services, plus a `ChannelProfile` recording the
 * connection as CONNECTED / IMPORTED with the provider-prefixed external id.
 *
 * `profile` is the owner's reviewed form (validated by `profileSchema`), never
 * the raw provider payload, so nothing becomes canonical without approval. It
 * guarantees services and a contact number, so the business is marked
 * STARTER_COMPLETE and the owner can enter the product.
 *
 * An existing Google link the owner pasted is kept (only status/source/id are
 * upgraded), and an org created only as a placeholder for the connect step is
 * renamed to the business.
 *
 * Throws `GbpListingAlreadyLinkedError` (and writes nothing) if another
 * location already holds the listing.
 */
export async function saveImportedProfile(
  workspace: Workspace,
  profile: ProfileInput,
  source: ImportSource
): Promise<ImportedProfileResult> {
  try {
    return await writeImportedProfile(workspace, profile, source);
  } catch (error) {
    // The only unique constraint this transaction can trip is the listing guard.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new GbpListingAlreadyLinkedError();
    }
    throw error;
  }
}

/** The transaction behind `saveImportedProfile`, separated so the unique-violation mapping stays in one place. */
async function writeImportedProfile(
  workspace: Workspace,
  profile: ProfileInput,
  source: ImportSource
): Promise<ImportedProfileResult> {
  const existing =
    source.mode === "new-business" ? null : workspace.business;
  const location = {
    city: profile.city,
    locality: profile.locality ?? null,
    state: profile.state ?? null,
    postalCode: profile.postalCode ?? null,
    address: profile.address ?? null,
    phone: profile.phone ?? null,
    whatsapp: profile.whatsapp ?? null,
    email: profile.email ?? null,
  };
  const businessFields = {
    name: profile.name,
    category: profile.category,
    type: profile.type,
    description: profile.description ?? null,
    website: profile.website ?? null,
    onboardingStatus: OnboardingStatus.STARTER_COMPLETE,
  };
  const externalId = formatGbpExternalId(
    source.provider,
    source.locationResourceName
  );

  if (existing) {
    const linked = existing.location?.channels.find(
      (channel) => channel.channel === Channel.GOOGLE_BUSINESS_PROFILE
    );
    assertRelinkAllowed(linked?.externalId, externalId);
  }

  return prisma.$transaction(async (tx) => {
    let businessId: string;
    let locationId: string;

    if (existing) {
      businessId = existing.id;
      await tx.business.update({ where: { id: businessId }, data: businessFields });
      if (existing.location) {
        locationId = existing.location.id;
        await tx.location.update({ where: { id: locationId }, data: location });
      } else {
        const created = await tx.location.create({
          data: { businessId, isPrimary: true, ...location },
          select: { id: true },
        });
        locationId = created.id;
      }
      await applyServices(tx, existing, profile.services);
    } else {
      // A placeholder org (no business yet) takes the business name; an org
      // that already has businesses keeps its name when another is added.
      if (workspace.businesses.length === 0) {
        await tx.organization.update({
          where: { id: workspace.organizationId },
          data: { name: profile.name },
        });
      }
      const created = await tx.business.create({
        data: {
          organizationId: workspace.organizationId,
          ...businessFields,
          locations: { create: { isPrimary: true, ...location } },
          services: {
            create: profile.services.map((name, sortOrder) => ({
              name,
              sortOrder,
            })),
          },
        },
        select: { id: true, locations: { select: { id: true } } },
      });
      businessId = created.id;
      locationId = created.locations[0].id;
    }

    await tx.channelProfile.upsert({
      where: {
        locationId_channel: {
          locationId,
          channel: Channel.GOOGLE_BUSINESS_PROFILE,
        },
      },
      update: {
        status: ChannelStatus.CONNECTED,
        source: FactSource.IMPORTED,
        externalId,
        placeId: source.placeId ?? null,
        listingVerification: toListingVerification(
          source.verification ?? "unknown"
        ),
        lastCheckedAt: new Date(),
      },
      create: {
        locationId,
        channel: Channel.GOOGLE_BUSINESS_PROFILE,
        status: ChannelStatus.CONNECTED,
        source: FactSource.IMPORTED,
        externalId,
        placeId: source.placeId ?? null,
        listingVerification: toListingVerification(
          source.verification ?? "unknown"
        ),
        lastCheckedAt: new Date(),
      },
    });

    return { businessId };
  });
}
