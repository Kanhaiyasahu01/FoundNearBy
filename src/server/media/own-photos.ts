import "server-only";

import { prisma } from "@/lib/prisma";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { approvedMediaCreateSchema, mediaCategoryLabel } from "@/server/media/payload";

/** A photo already on the owner's Google listing, offered as a choice in the post composer. */
export type GooglePhotoChoice = {
  id: string;
  /** The address of the photo on Google, used as the post's photo link. */
  url: string;
  /** A small version for the picker (the photo itself when Google gives none). */
  thumb: string;
  /** Where it sits on the listing ("Outside / storefront"), for the picker's caption. */
  label: string;
  /** The owner's private tag for it ("diwali"), when it was added through FoundNearBy with one. */
  tag: string | null;
  /** Google's category for it ("PRODUCT", "EXTERIOR"), or null when Google gave none. */
  category: string | null;
};

/** How many of the owner's confirmed photo actions are read to recover their tags. */
const TAGGED_LOOKUP_MAX = 300;

/**
 * The owner's private tags by the photo's Google name, from the photos FoundNearBy sent that Google
 * confirmed. These are the owner's own words, kept in our records, so they are not Google content.
 */
async function loadPhotoTags(businessId: string): Promise<Map<string, string>> {
  const rows = await prisma.action.findMany({
    where: { businessId, type: "GBP_MEDIA_CREATE", status: "VERIFIED" },
    orderBy: { verifiedAt: "desc" },
    take: TAGGED_LOOKUP_MAX,
    select: { approvedPayload: true },
  });
  const tags = new Map<string, string>();
  for (const row of rows) {
    const parsed = approvedMediaCreateSchema.safeParse(row.approvedPayload);
    if (parsed.success && parsed.data.mediaName && parsed.data.tag) tags.set(parsed.data.mediaName, parsed.data.tag);
  }
  return tags;
}

/** Most choices offered; the picker is a strip, not a library. */
const CHOICES_MAX = 18;

/**
 * The owner's own photos on the listing, live from Google (never stored): the ones the OWNER added, not
 * customers' photos. Empty when the listing is unverified, Google cannot be reached, or media is not
 * supported, so the composer simply shows no strip.
 */
export async function listOwnGooglePhotos(businessId: string, organizationId: string): Promise<GooglePhotoChoice[]> {
  const target = await loadGbpTarget(businessId);
  if (!target) return [];
  if (!(await googleAccess(businessId)).allowed) return [];
  const ready = await resolveGbpRead(organizationId, target.externalRef);
  if ("unavailable" in ready) return [];
  if (ready.provider.capabilities().media !== "supported") return [];

  try {
    const [list, tags] = await Promise.all([ready.provider.listMedia({ organizationId }, ready.resourceName), loadPhotoTags(businessId)]);
    return list.items
      .filter((item) => !item.hasAttribution && item.googleUrl?.startsWith("https://"))
      .slice(0, CHOICES_MAX)
      .map((item) => ({
        id: item.name,
        url: item.googleUrl as string,
        thumb: item.thumbnailUrl?.startsWith("https://") ? item.thumbnailUrl : (item.googleUrl as string),
        label: mediaCategoryLabel(item.category),
        tag: tags.get(item.name) ?? null,
        category: item.category,
      }));
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return [];
  }
}

/**
 * The Google names of photos already used in a post (waiting, approved or sent) in the last 120
 * days, so the agent does not put the same picture in post after post. Only photos picked from the
 * listing carry a name; an uploaded photo has none and is never "reused".
 */
export async function loadUsedPhotoNames(businessId: string, now = new Date()): Promise<Set<string>> {
  const rows = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_LOCAL_POST",
      status: { not: "DISMISSED" },
      createdAt: { gte: new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { payload: true, approvedPayload: true },
  });
  const names = new Set<string>();
  for (const row of rows) {
    for (const source of [row.approvedPayload, row.payload]) {
      const name = (source as { photoMediaName?: unknown } | null)?.photoMediaName;
      if (typeof name === "string" && name) names.add(name);
    }
  }
  return names;
}
