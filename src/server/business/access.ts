import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type {
  BusinessType,
  Channel,
  ChannelStatus,
  OnboardingStatus,
} from "@/generated/prisma/enums";
import { getSessionUser } from "@/server/auth/session";
import { readActiveBusinessCookie } from "@/server/business/active-business";
import { BUSINESS_LIST_LIMIT } from "@/server/business/limits";
import { parseRegularHours } from "@/server/business/hours";
import type { GbpRegularHours } from "@/server/channels/gbp/types";

export type LocationSnapshot = {
  id: string;
  city: string;
  locality: string | null;
  state: string | null;
  postalCode: string | null;
  address: string | null;
  /** ISO country code of the listing ("IN", "US"); picks the festival calendar. Absent in older fixtures. */
  country?: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  regularHours: GbpRegularHours | null;
  channels: readonly {
    channel: Channel;
    status: ChannelStatus;
    url: string | null;
    /** Provider-prefixed resource id for connected channels (see gbp/connection.ts). */
    externalId: string | null;
  }[];
};

export type BusinessSnapshot = {
  id: string;
  name: string;
  category: string;
  type: BusinessType;
  description: string | null;
  website: string | null;
  onboardingStatus: OnboardingStatus;
  /** Null until step 2 of onboarding creates the primary location. */
  location: LocationSnapshot | null;
  services: readonly { id: string; name: string }[];
};

/** Narrow row for the business switcher (no location tree). */
export type BusinessListItem = {
  id: string;
  name: string;
  category: string;
  onboardingStatus: OnboardingStatus;
};

/** A null business means the user has an organization but has not started onboarding. */
export type Workspace = {
  organizationId: string;
  /** Active business for this request (cookie preference, else oldest). */
  business: BusinessSnapshot | null;
  /** All businesses in the org (bounded) for the switcher. */
  businesses: readonly BusinessListItem[];
};

/** Narrow business projection shared by the workspace loader and id-based loader. */
const businessSelect = {
  id: true,
  name: true,
  category: true,
  type: true,
  description: true,
  website: true,
  onboardingStatus: true,
  services: {
    orderBy: { sortOrder: "asc" as const },
    select: { id: true, name: true },
  },
  locations: {
    where: { isPrimary: true },
    take: 1,
    select: {
      id: true,
      city: true,
      locality: true,
      state: true,
      postalCode: true,
      address: true,
      country: true,
      phone: true,
      whatsapp: true,
      email: true,
      regularHours: true,
      channels: {
        select: {
          channel: true,
          status: true,
          url: true,
          externalId: true,
        },
      },
    },
  },
} as const;

/** Cap so the switcher stays phone-friendly; orgs beyond this use pagination later. */
export { BUSINESS_LIST_LIMIT };

/**
 * Load the signed-in user's workspace (organization + active business + list)
 * in ONE query. Cached per request so the guard, dashboard and wizard share it.
 *
 * Active business = cookie preference when it belongs to the org, else the
 * oldest business. Client-sent ids are never authority.
 */
export const getWorkspace = cache(async (): Promise<Workspace | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const preferredId = await readActiveBusinessCookie();

  const membership = await prisma.organizationMember.findFirst({
    relationLoadStrategy: "join",
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      organizationId: true,
      organization: {
        select: {
          businesses: {
            orderBy: { createdAt: "asc" },
            take: BUSINESS_LIST_LIMIT,
            select: businessSelect,
          },
        },
      },
    },
  });

  if (!membership) return null;

  const rows = membership.organization.businesses;
  const businesses: BusinessListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    onboardingStatus: row.onboardingStatus,
  }));

  if (rows.length === 0) {
    return {
      organizationId: membership.organizationId,
      business: null,
      businesses: [],
    };
  }

  const activeRow =
    (preferredId ? rows.find((row) => row.id === preferredId) : null) ??
    rows[0];

  const { locations, ...business } = activeRow;
  return {
    organizationId: membership.organizationId,
    businesses,
    business: {
      ...business,
      location: locations[0] ? toLocationSnapshot(locations[0]) : null,
    },
  };
});

/** Map Prisma location row (incl. Json hours) to the narrow UI snapshot. */
function toLocationSnapshot(row: {
  id: string;
  city: string;
  locality: string | null;
  state: string | null;
  postalCode: string | null;
  address: string | null;
  country: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  regularHours: unknown;
  channels: LocationSnapshot["channels"][number][];
}): LocationSnapshot {
  return {
    id: row.id,
    city: row.city,
    locality: row.locality,
    state: row.state,
    postalCode: row.postalCode,
    address: row.address,
    country: row.country,
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    regularHours: parseRegularHours(row.regularHours),
    channels: row.channels,
  };
}

/**
 * Fresh, uncached read of one business by id. Only for server code that just
 * wrote the row (so it holds a trusted id) and needs post-write state — the
 * request-cached `getWorkspace` would still return the pre-write snapshot.
 */
export async function loadBusinessSnapshot(
  businessId: string
): Promise<BusinessSnapshot | null> {
  const row = await prisma.business.findUnique({
    relationLoadStrategy: "join",
    where: { id: businessId },
    select: businessSelect,
  });
  if (!row) return null;

  const { locations, ...business } = row;
  return {
    ...business,
    location: locations[0] ? toLocationSnapshot(locations[0]) : null,
  };
}

/**
 * True when `businessId` belongs to the signed-in user's organization.
 * Used by switch/create flows; never trust the id alone as authority.
 */
export async function assertBusinessInWorkspace(
  businessId: string
): Promise<{ organizationId: string } | null> {
  const user = await getSessionUser();
  if (!user) return null;

  const row = await prisma.business.findFirst({
    where: {
      id: businessId,
      organization: { members: { some: { userId: user.id } } },
    },
    select: { organizationId: true },
  });
  return row;
}
