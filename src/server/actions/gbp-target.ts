import "server-only";

import { prisma } from "@/lib/prisma";
import type { CanonicalContact, RemoteContact } from "@/server/actions/gbp-diff";
import { parseRegularHours } from "@/server/business/hours";
import { GbpApiError, GbpError } from "@/server/channels/gbp/errors";
import { parseGbpExternalId } from "@/server/channels/gbp/connection";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { GbpLocation } from "@/server/channels/gbp/types";

/** A business's connected Google listing plus its canonical contact data. */
export type GbpTarget = {
  organizationId: string;
  externalRef: string;
  canonical: CanonicalContact;
};

/**
 * Load what a GBP job needs about a business in ONE query: its tenant, the
 * canonical description/website/phone/hours, and the connected Google listing
 * (if any). Null when there is no connected listing, so callers simply stop.
 */
export async function loadGbpTarget(businessId: string): Promise<GbpTarget | null> {
  const business = await prisma.business.findUnique({
    relationLoadStrategy: "join",
    where: { id: businessId },
    select: {
      organizationId: true,
      description: true,
      website: true,
      // Bounded: a profile never needs more than the most services one run proposes.
      services: {
        orderBy: { sortOrder: "asc" },
        take: 100,
        select: { name: true, description: true },
      },
      locations: {
        where: { isPrimary: true },
        take: 1,
        select: {
          phone: true,
          regularHours: true,
          channels: {
            where: { channel: "GOOGLE_BUSINESS_PROFILE", status: "CONNECTED" },
            take: 1,
            select: { externalId: true },
          },
        },
      },
    },
  });
  const location = business?.locations[0];
  const externalRef = location?.channels[0]?.externalId;
  if (!business || !location || !externalRef) return null;

  return {
    organizationId: business.organizationId,
    externalRef,
    canonical: {
      description: business.description,
      website: business.website,
      phone: location.phone,
      regularHours: parseRegularHours(location.regularHours),
      services: business.services,
    },
  };
}

/** Why a job cannot talk to Google right now. Not an error: the owner or the deployment must act. */
export type GbpUnavailable =
  | "provider_off"
  | "provider_changed"
  | "write_unsupported"
  | "not_connected";

/** The listing's provider plus the resource name to call, when everything lines up. */
export type GbpReady = { provider: GbpProvider; resourceName: string };

/**
 * Resolve the provider for a stored listing (read path): GBP is on, the
 * listing belongs to the active provider, and the workspace holds a grant.
 * Does not require write capability — used for performance and other reads.
 */
export async function resolveGbpRead(
  organizationId: string,
  externalRef: string
): Promise<GbpReady | { unavailable: GbpUnavailable }> {
  const provider = getGbpProvider();
  if (!provider) return { unavailable: "provider_off" };

  const parsed = parseGbpExternalId(externalRef);
  if (!parsed || parsed.provider !== provider.id) {
    return { unavailable: "provider_changed" };
  }
  if ((await provider.grantStatus({ organizationId })) === "not_connected") {
    return { unavailable: "not_connected" };
  }
  return { provider, resourceName: parsed.resourceName };
}

/**
 * Resolve for writes: same as `resolveGbpRead` plus `capabilities().writeProfile`.
 * Product code never inspects which backend it is.
 */
export async function resolveGbp(
  organizationId: string,
  externalRef: string
): Promise<GbpReady | { unavailable: GbpUnavailable }> {
  const ready = await resolveGbpRead(organizationId, externalRef);
  if ("unavailable" in ready) return ready;
  if (ready.provider.capabilities().writeProfile !== "supported") {
    return { unavailable: "write_unsupported" };
  }
  return ready;
}

/**
 * Read one listing back from the channel (a fresh read, never the write
 * response) in the neutral shape the comparison needs. Null when the listing
 * is no longer among the owner's locations. Propagates `GbpError`s.
 */
export async function readRemoteContact(
  ready: GbpReady,
  organizationId: string
): Promise<RemoteContact | null> {
  return (await readRemoteListing(ready, organizationId))?.remote ?? null;
}

/**
 * Like `readRemoteContact`, but also returns the whole listing, for the profile
 * change guard (name, address and the other watched fields). One Google read.
 */
export async function readRemoteListing(
  ready: GbpReady,
  organizationId: string
): Promise<{ remote: RemoteContact; location: GbpLocation } | null> {
  const locations = await ready.provider.listLocations({ organizationId });
  const found = locations.find((l) => l.resourceName === ready.resourceName);
  if (!found) return null;
  return {
    location: found,
    remote: {
      description: found.description,
      websiteUri: found.websiteUri,
      primaryPhone: found.primaryPhone,
      regularHours: found.regularHours,
      categories: found.categories,
      serviceNames: found.serviceNames,
      predefinedServiceNames: found.predefinedServiceNames,
      canModifyServices: found.canModifyServices,
      unreviewedGoogleUpdates: found.unreviewedGoogleUpdates,
      verification: found.verification,
      placeId: found.placeId,
    },
  };
}

/** Safe log label for a failure; never the message of an unknown error. */
export function errorLabel(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/**
 * Can a retry plausibly succeed? Network faults, 429 and 5xx can; auth,
 * unsupported, not-connected and other 4xx answers cannot (the owner or the
 * deployment must act). Non-GBP errors are treated as transient, bounded by
 * the job's attempt limit.
 */
export function isTransientGbpFailure(error: unknown): boolean {
  if (error instanceof GbpApiError) {
    return error.status === null || error.status === 429 || error.status >= 500;
  }
  return !(error instanceof GbpError);
}
