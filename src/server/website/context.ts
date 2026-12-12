import "server-only";

import { prisma } from "@/lib/prisma";
import { parseRegularHours } from "@/server/business/hours";
import type { CategoriesData } from "@/server/guard/snapshot";
import { parseBrandVoice } from "@/server/reputation/voice";
import {
  buildBusinessContext,
  type BusinessContext,
  CONTEXT_MAX_PHOTOS,
  CONTEXT_MAX_SERVICES,
} from "@/server/website/context-model";

function additionalCategoryNames(snapshotData: unknown): string[] {
  const field = (snapshotData as { categories?: { data?: unknown } } | null)?.categories?.data as
    | Partial<CategoriesData>
    | null
    | undefined;
  return Array.isArray(field?.additional) ? field.additional.map((c) => c.name).filter(Boolean) : [];
}

/**
 * Read one business's details fresh, shaped for the website builder. Tenant-scoped by the id the caller already
 * holds (the session's business, never a client-sent one). Selects only the public facts the package allows:
 * no reviews table, no tokens, no owner email.
 */
export async function loadBusinessContext(businessId: string, now: Date = new Date()): Promise<BusinessContext | null> {
  const business = await prisma.business.findUnique({
    relationLoadStrategy: "join",
    where: { id: businessId },
    select: {
      name: true,
      category: true,
      description: true,
      brandVoice: true,
      locations: {
        where: { isPrimary: true },
        take: 1,
        select: {
          city: true,
          locality: true,
          state: true,
          postalCode: true,
          address: true,
          country: true,
          phone: true,
          whatsapp: true,
          regularHours: true,
          channels: { where: { channel: "GOOGLE_BUSINESS_PROFILE" }, take: 1, select: { url: true } },
        },
      },
      services: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        take: CONTEXT_MAX_SERVICES,
        select: { name: true, description: true },
      },
      imageAssets: {
        orderBy: { createdAt: "desc" },
        take: CONTEXT_MAX_PHOTOS,
        select: { url: true, width: true, height: true },
      },
      listingSnapshot: { select: { data: true } },
    },
  });
  if (!business) return null;

  const location = business.locations[0] ?? null;
  const voice = parseBrandVoice(business.brandVoice);
  return buildBusinessContext({
    now,
    name: business.name,
    category: business.category,
    additionalCategories: additionalCategoryNames(business.listingSnapshot?.data),
    description: business.description,
    location: location
      ? {
          phone: location.phone,
          whatsapp: location.whatsapp,
          address: location.address,
          locality: location.locality,
          city: location.city,
          state: location.state,
          postalCode: location.postalCode,
          country: location.country,
          regularHours: parseRegularHours(location.regularHours),
        }
      : null,
    mapsUrl: location?.channels[0]?.url ?? null,
    services: business.services,
    voice: { tone: voice.tone, words: voice.words },
    photos: business.imageAssets,
  });
}
