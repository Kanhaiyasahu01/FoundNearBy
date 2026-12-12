import type { BusinessType } from "@/generated/prisma/enums";
import type { BusinessSnapshot } from "@/server/business/access";
import { normalizePhone, normalizeWebsite } from "@/server/business/contact-format";
import type { GbpLocation } from "@/server/channels/gbp/types";

/**
 * Editable review-screen values derived from a provider location. Unknown
 * values are empty strings (never invented) so the form can ask the owner.
 */
export type ImportDraft = {
  name: string;
  category: string;
  /** Null when the provider gave no way to tell storefront from service-area. */
  type: BusinessType | null;
  city: string;
  locality: string;
  state: string;
  postalCode: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  description: string;
  services: string[];
};

/** Starter facts the owner must still provide before the profile can go live. */
export type MissingStarterField =
  | "name"
  | "category"
  | "type"
  | "city"
  | "services"
  | "contact";

/** Which review-screen fields came straight from the provider (shown as "Imported"). */
export type ImportedFieldKey = keyof ImportDraft;

export type ImportDraftResult = {
  draft: ImportDraft;
  imported: ReadonlySet<ImportedFieldKey>;
  missing: readonly MissingStarterField[];
};

const MAX_SERVICES = 30;
const MAX_SERVICE_LENGTH = 80;

/** Storefront vs service-area from what the provider reports; null when it says neither. */
function deriveType(location: GbpLocation): BusinessType | null {
  const hasAddress = location.address !== null;
  const hasArea = location.serviceAreaPlaces.length > 0;
  if (hasAddress && hasArea) return "HYBRID";
  if (hasAddress) return "STOREFRONT";
  if (hasArea) return "SERVICE_AREA";
  return null;
}

/**
 * Turn a provider location into review-screen values. Provider data wins where
 * it exists; otherwise what the owner already saved is kept, so reconnecting
 * Google never wipes facts the owner typed. Phone and website are normalised
 * with the same rules as manual entry, and anything that cannot be normalised
 * is left blank for the owner rather than guessed.
 *
 * The result is a DRAFT: nothing becomes canonical until the owner confirms.
 */
export function buildImportDraft(
  location: GbpLocation,
  existing: BusinessSnapshot | null
): ImportDraftResult {
  const imported = new Set<ImportedFieldKey>();
  const current = existing?.location ?? null;

  /** Prefer the provider value (and mark it imported), else the saved one. */
  function pick(
    key: ImportedFieldKey,
    fromProvider: string | null | undefined,
    saved: string | null | undefined
  ): string {
    const value = fromProvider?.trim();
    if (value) {
      imported.add(key);
      return value;
    }
    return saved?.trim() ?? "";
  }

  const providerServices = location.serviceNames
    .map((name) => name.trim().replace(/\s+/g, " "))
    .filter((name) => name.length > 0 && name.length <= MAX_SERVICE_LENGTH)
    .slice(0, MAX_SERVICES);
  if (providerServices.length > 0) imported.add("services");

  const derivedType = deriveType(location);
  if (derivedType) imported.add("type");

  const draft: ImportDraft = {
    name: pick("name", location.title, existing?.name),
    category: pick("category", location.primaryCategory, existing?.category),
    type: derivedType ?? existing?.type ?? null,
    city: pick(
      "city",
      location.address?.locality ?? location.serviceAreaPlaces[0],
      current?.city
    ),
    locality: current?.locality ?? "",
    state: pick("state", location.address?.region, current?.state),
    postalCode: pick("postalCode", location.address?.postalCode, current?.postalCode),
    address: pick(
      "address",
      location.address?.lines.join(", "),
      current?.address
    ),
    phone: pick(
      "phone",
      location.primaryPhone ? normalizePhone(location.primaryPhone) : null,
      current?.phone
    ),
    whatsapp: current?.whatsapp ?? "",
    email: current?.email ?? "",
    website: pick(
      "website",
      location.websiteUri ? normalizeWebsite(location.websiteUri) : null,
      existing?.website
    ),
    description: pick(
      "description",
      location.description,
      existing?.description
    ).slice(0, 600),
    services:
      providerServices.length > 0
        ? providerServices
        : (existing?.services.map((service) => service.name) ?? []),
  };

  const missing: MissingStarterField[] = [];
  if (!draft.name) missing.push("name");
  if (!draft.category) missing.push("category");
  if (!draft.type) missing.push("type");
  if (!draft.city) missing.push("city");
  if (draft.services.length === 0) missing.push("services");
  if (!draft.phone && !draft.whatsapp) missing.push("contact");

  return { draft, imported, missing };
}
