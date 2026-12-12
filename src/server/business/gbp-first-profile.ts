import type { BusinessType } from "@/generated/prisma/enums";
import { collapse } from "@/server/actions/gbp-diff";
import { normalizePhone } from "@/server/business/contact-format";
import { serializeRegularHours } from "@/server/business/hours";
import type { ProfileInput } from "@/server/business/schemas";
import { GBP_SERVICE_NAME_MAX, type GbpLocation } from "@/server/channels/gbp/types";

/** Most services copied from Google at import (the working copy holds at most this many). */
const MAX_SERVICES = 100;

function deriveType(location: GbpLocation): BusinessType {
  const hasAddress = location.address !== null;
  const hasArea = location.serviceAreaPlaces.length > 0;
  if (hasAddress && hasArea) return "HYBRID";
  if (!hasAddress && hasArea) return "SERVICE_AREA";
  return "STOREFRONT";
}

/**
 * Linking Google to a business the owner ALREADY has (for example one created by hand, found at
 * sign-in): Google leads for what Google holds, but nothing the owner typed that Google does not
 * hold may be lost. Keeps the owner's WhatsApp and email, their category label (the healthcare
 * and legal guardrail packs are chosen from it), a phone or services when Google has none, and
 * their existing services when the listing lists none. Pure.
 */
export function mergeWithExistingBusiness(
  profile: ProfileInput,
  existing: {
    category: string;
    services: readonly { name: string }[];
    location: { phone: string | null; whatsapp: string | null; email: string | null } | null;
  }
): ProfileInput {
  return {
    ...profile,
    category: existing.category.trim() || profile.category,
    phone: profile.phone ?? existing.location?.phone ?? undefined,
    whatsapp: existing.location?.whatsapp ?? undefined,
    email: existing.location?.email ?? undefined,
    services: profile.services.length > 0 ? profile.services : existing.services.map((s) => s.name),
  };
}

/**
 * Build the working copy of a business straight from the Google listing, with NO review step
 * (ADR 0031: Google leads, the owner no longer retypes or confirms what Google already says).
 * Pure. Nothing is invented: a field Google lacks stays empty, and the few values the database
 * requires get a plain placeholder the next sync replaces. It deliberately does not go through
 * `profileSchema`, whose manual-entry limits (a 600-character description, 30 services, a
 * required phone) do not apply to a listing Google already holds.
 */
export function buildGoogleFirstProfile(location: GbpLocation): ProfileInput {
  const seen = new Set<string>();
  const services: string[] = [];
  for (const raw of location.serviceNames) {
    const name = collapse(raw);
    const key = name.toLowerCase();
    if (!name || name.length > GBP_SERVICE_NAME_MAX || seen.has(key)) continue;
    seen.add(key);
    services.push(name);
    if (services.length >= MAX_SERVICES) break;
  }

  const address = location.address;
  const phone = location.primaryPhone ? normalizePhone(location.primaryPhone) : null;
  // Google's exact string, like the sync stores it, so the two never disagree.
  const website = location.websiteUri?.trim() || null;

  return {
    name: collapse(location.title ?? "") || "My business",
    category: collapse(location.primaryCategory ?? "") || "Local business",
    type: deriveType(location),
    city:
      address?.locality?.trim() ||
      location.serviceAreaPlaces[0]?.trim() ||
      address?.region?.trim() ||
      "Not set",
    locality: undefined,
    state: address?.region?.trim() || undefined,
    postalCode: address?.postalCode?.trim() || undefined,
    address: address?.lines.map((l) => l.trim()).filter(Boolean).join(", ") || undefined,
    phone: phone ?? undefined,
    whatsapp: undefined,
    email: undefined,
    website: website ?? undefined,
    description: location.description?.trim() || undefined,
    googleProfileUrl: undefined,
    services,
    regularHours: location.regularHours ? serializeRegularHours(location.regularHours) : undefined,
  } as ProfileInput;
}
