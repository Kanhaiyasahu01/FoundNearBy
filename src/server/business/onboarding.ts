import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  Channel,
  ChannelStatus,
  FactSource,
  MemberRole,
  OnboardingStatus,
} from "@/generated/prisma/enums";
import type { BusinessSnapshot, Workspace } from "@/server/business/access";
import type {
  BasicsInput,
  ConnectedProfileInput,
  ContactInput,
  OfferInput,
  ProfileInput,
} from "@/server/business/schemas";

type Tx = Prisma.TransactionClient;

/**
 * Replace a business's services with `names` while keeping existing rows (and
 * any descriptions added later) for names that stay. Matching is case-insensitive.
 */
export async function applyServices(
  tx: Tx,
  business: BusinessSnapshot,
  names: readonly string[]
): Promise<void> {
  const existingByName = new Map(
    business.services.map((service) => [service.name.toLowerCase(), service])
  );
  const keep = new Set(names.map((name) => name.toLowerCase()));

  const removedIds = business.services
    .filter((service) => !keep.has(service.name.toLowerCase()))
    .map((service) => service.id);
  if (removedIds.length > 0) {
    await tx.service.deleteMany({
      where: { businessId: business.id, id: { in: removedIds } },
    });
  }

  for (const [index, name] of names.entries()) {
    const existing = existingByName.get(name.toLowerCase());
    if (existing) {
      await tx.service.update({
        where: { id: existing.id },
        data: { name, sortOrder: index },
      });
    } else {
      await tx.service.create({
        data: { businessId: business.id, name, sortOrder: index },
      });
    }
  }
}

/**
 * Record (or clear) the owner-pasted Google Business Profile link. This only
 * stores the link as DISCOVERED/OWNER_PROVIDED — a connected profile (set by
 * the future GBP connector) is never removed by a blank form field.
 */
async function applyGoogleProfileLink(
  tx: Tx,
  locationId: string,
  url: string | undefined
): Promise<void> {
  if (url) {
    await tx.channelProfile.upsert({
      where: {
        locationId_channel: {
          locationId,
          channel: Channel.GOOGLE_BUSINESS_PROFILE,
        },
      },
      update: { url },
      create: {
        locationId,
        channel: Channel.GOOGLE_BUSINESS_PROFILE,
        status: ChannelStatus.DISCOVERED,
        source: FactSource.OWNER_PROVIDED,
        url,
      },
    });
    return;
  }

  await tx.channelProfile.deleteMany({
    where: {
      locationId,
      channel: Channel.GOOGLE_BUSINESS_PROFILE,
      status: ChannelStatus.DISCOVERED,
      source: FactSource.OWNER_PROVIDED,
    },
  });
}

/**
 * Make sure the signed-in user has an organization and return its id. Used by
 * the Google import connect step, which needs a tenant before any business
 * exists. The name is a placeholder until the import is confirmed.
 */
export async function ensureOrganization(
  userId: string,
  workspace: Workspace | null,
  placeholderName: string
): Promise<string> {
  if (workspace) return workspace.organizationId;

  const organization = await prisma.organization.create({
    data: {
      name: placeholderName,
      members: { create: { userId, role: MemberRole.OWNER } },
    },
    select: { id: true },
  });
  return organization.id;
}

/**
 * Manual step 1: business name + city. Creates the organization, owner
 * membership, a DRAFT business and its primary location on first save (one
 * transaction, so a half-created tenant cannot exist); later saves update them.
 *
 * `category` is "" until step 2 — it is required by the schema, and the
 * wizard derives "category missing" from the empty string, so a DRAFT row is
 * never mistaken for a finished profile (see `firstIncompleteStep`).
 */
export async function saveBasics(
  userId: string,
  workspace: Workspace | null,
  input: BasicsInput
): Promise<void> {
  const business = workspace?.business ?? null;

  if (business) {
    await prisma.$transaction(async (tx) => {
      await tx.business.update({
        where: { id: business.id },
        data: { name: input.name },
      });
      if (business.location) {
        await tx.location.update({
          where: { id: business.location.id },
          data: { city: input.city },
        });
      } else {
        await tx.location.create({
          data: { businessId: business.id, isPrimary: true, city: input.city },
        });
      }
    });
    return;
  }

  const draft = {
    name: input.name,
    category: "",
    locations: { create: { isPrimary: true, city: input.city } },
  };

  if (workspace) {
    await prisma.business.create({
      data: { organizationId: workspace.organizationId, ...draft },
    });
    return;
  }

  await prisma.organization.create({
    data: {
      name: input.name,
      members: { create: { userId, role: MemberRole.OWNER } },
      businesses: { create: draft },
    },
  });
}

/** Manual step 2: category, how customers reach the business, and services. */
export async function saveOffer(
  business: BusinessSnapshot,
  input: OfferInput
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.business.update({
      where: { id: business.id },
      data: { category: input.category, type: input.type },
    });
    await applyServices(tx, business, input.services);
  });
}

/**
 * Manual step 3. Saves contact + optional links and flips the business to
 * STARTER_COMPLETE — the point at which the owner enters the product.
 * Callers must ensure the location and services already exist.
 */
export async function saveContact(
  business: BusinessSnapshot & { location: NonNullable<BusinessSnapshot["location"]> },
  input: ContactInput
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.location.update({
      where: { id: business.location.id },
      data: {
        phone: input.phone ?? null,
        whatsapp: input.whatsapp ?? null,
      },
    });
    await applyGoogleProfileLink(tx, business.location.id, input.googleProfileUrl);
    await tx.business.update({
      where: { id: business.id },
      data: {
        website: input.website ?? null,
        onboardingStatus: OnboardingStatus.STARTER_COMPLETE,
      },
    });
  });
}

/**
 * Save only what FoundNearBy owns for a Google-connected listing (ADR 0031): the category label,
 * the business type, services, WhatsApp and email. Name, description, website, phone, hours and
 * address are Google's and are refreshed by the sync, so nothing here can overwrite them.
 */
export async function saveOwnerProfileFields(
  business: BusinessSnapshot & { location: NonNullable<BusinessSnapshot["location"]> },
  input: ConnectedProfileInput
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.business.update({
      where: { id: business.id },
      data: { category: input.category, type: input.type },
    });
    await tx.location.update({
      where: { id: business.location.id },
      data: { whatsapp: input.whatsapp ?? null, email: input.email ?? null },
    });
    await applyServices(tx, business, input.services);
  });
}

/** Full profile edit from /business — all facts in one atomic write. */
export async function saveProfile(
  business: BusinessSnapshot & { location: NonNullable<BusinessSnapshot["location"]> },
  input: ProfileInput
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.business.update({
      where: { id: business.id },
      data: {
        name: input.name,
        category: input.category,
        type: input.type,
        description: input.description ?? null,
        website: input.website ?? null,
      },
    });
    await tx.location.update({
      where: { id: business.location.id },
      data: {
        city: input.city,
        locality: input.locality ?? null,
        state: input.state ?? null,
        postalCode: input.postalCode ?? null,
        address: input.address ?? null,
        phone: input.phone ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        ...(input.regularHours !== undefined
          ? {
              regularHours: input.regularHours
                ? (JSON.parse(input.regularHours) as Prisma.InputJsonValue)
                : Prisma.DbNull,
            }
          : {}),
      },
    });
    await applyGoogleProfileLink(tx, business.location.id, input.googleProfileUrl);
    await applyServices(tx, business, input.services);
  });
}
