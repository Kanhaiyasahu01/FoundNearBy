import "server-only";

import { prisma } from "@/lib/prisma";
import { Channel } from "@/generated/prisma/enums";
import { formatGbpExternalId } from "@/server/channels/gbp/connection";
import type { GbpProviderId } from "@/server/channels/gbp/types";

type LinkedElsewhereInput = {
  /** The workspace asking. Its own links never count as "elsewhere". */
  organizationId: string;
  provider: GbpProviderId;
  /** Business Information v1 resource names, e.g. `locations/123`. */
  resourceNames: readonly string[];
};

/**
 * Which of these listings are already linked to a DIFFERENT workspace.
 *
 * A listing the provider says this owner can reach may still belong to another
 * FoundNearBy tenant (two logins for one person, an agency and its client, or a
 * sandbox that is not tied to a Google identity). Offering or importing it
 * would let two tenants manage one listing, so the picker hides these and the
 * import re-checks. One indexed query for the whole batch; bounded by the
 * number of listings the provider returned.
 */
export async function findLocationsLinkedElsewhere(
  input: LinkedElsewhereInput
): Promise<ReadonlySet<string>> {
  if (input.resourceNames.length === 0) return new Set();

  const externalIds = input.resourceNames.map((name) =>
    formatGbpExternalId(input.provider, name)
  );
  const rows = await prisma.channelProfile.findMany({
    where: {
      channel: Channel.GOOGLE_BUSINESS_PROFILE,
      externalId: { in: externalIds },
      location: {
        business: { organizationId: { not: input.organizationId } },
      },
    },
    select: { externalId: true },
    take: externalIds.length,
  });

  const linked = new Set(rows.map((row) => row.externalId));
  return new Set(
    input.resourceNames.filter((name, index) => linked.has(externalIds[index]))
  );
}

export type OwnLinkedLocation = { businessId: string; businessName: string };

/**
 * Which of these listings are already linked to a business in the SAME
 * workspace (resource name -> that business). The multi-location picker shows
 * them as "Already added" instead of offering them again, and the import
 * refuses them with their own message rather than the cross-account one.
 */
export async function findLocationsLinkedInOrganization(
  input: LinkedElsewhereInput
): Promise<ReadonlyMap<string, OwnLinkedLocation>> {
  if (input.resourceNames.length === 0) return new Map();

  const externalIds = input.resourceNames.map((name) =>
    formatGbpExternalId(input.provider, name)
  );
  const rows = await prisma.channelProfile.findMany({
    where: {
      channel: Channel.GOOGLE_BUSINESS_PROFILE,
      externalId: { in: externalIds },
      location: { business: { organizationId: input.organizationId } },
    },
    select: {
      externalId: true,
      location: { select: { business: { select: { id: true, name: true } } } },
    },
    take: externalIds.length,
  });

  const byExternalId = new Map(
    rows.map((row) => [
      row.externalId,
      {
        businessId: row.location.business.id,
        businessName: row.location.business.name,
      },
    ])
  );
  const result = new Map<string, OwnLinkedLocation>();
  input.resourceNames.forEach((name, index) => {
    const found = byExternalId.get(externalIds[index]);
    if (found) result.set(name, found);
  });
  return result;
}
