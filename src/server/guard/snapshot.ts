import { z } from "zod";
import { collapse, phoneKey, websiteKey } from "@/server/actions/gbp-diff";
import { formatRegularHours, regularHoursKey } from "@/server/business/hours";
import type { GbpLocation } from "@/server/channels/gbp/types";

/**
 * The listing fields the profile change guard watches (ADR 0028). Name and
 * address are watched too, although FoundNearBy cannot write them: the owner
 * still wants to know someone changed them.
 */
export const GUARD_FIELDS = [
  "title",
  "address",
  "phone",
  "website",
  "description",
  "hours",
  "categories",
  "services",
] as const;
export type GuardField = (typeof GUARD_FIELDS)[number];

/** Owner-readable label for each watched field. */
export const GUARD_FIELD_LABEL: Record<GuardField, string> = {
  title: "Business name",
  address: "Address",
  phone: "Phone number",
  website: "Website",
  description: "Description",
  hours: "Opening hours",
  categories: "Categories",
  services: "Services",
};

/**
 * One field in comparable form. `key` is what two snapshots are compared by: it
 * ignores formatting Google changes on its own (a phone returned as
 * "+91 98765 43210" for "098765 43210", a website with or without "www."), using
 * the same rules as detection's `remoteMatches`. `display` is what the owner sees.
 */
export type SnapshotField = {
  key: string | null;
  display: string | null;
  /**
   * Structured value kept only for fields that can be put back (categories, services),
   * so a change can store its old and new value. OPTIONAL on purpose: a snapshot stored
   * before this existed must still parse, or the guard would restart its baseline and
   * lose any change made since the last check.
   */
  data?: SnapshotJson;
};

/** Plain JSON, so a snapshot can be stored in a JSON column. */
export type SnapshotJson =
  | string
  | number
  | boolean
  | null
  | SnapshotJson[]
  | { [key: string]: SnapshotJson };

/** Categories as the guard stores them: ids for the write, names to show. */
export type CategoriesData = {
  primary: { id: string; name: string } | null;
  additional: { id: string; name: string }[];
};

/** Most service names kept in a snapshot or change (a listing never needs more to restore). */
const MAX_SERVICE_NAMES = 100;

export type ListingSnapshotData = Record<GuardField, SnapshotField>;

const EMPTY: SnapshotField = { key: null, display: null };

/** Lowercase letters and digits only, single-spaced: an address compared by what it says. */
function addressKey(parts: readonly string[]): string {
  return parts
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function field(key: string | null, display: string | null): SnapshotField {
  return key ? { key, display } : EMPTY;
}

/**
 * Reduce a Google listing to the watched fields in comparable form. Pure.
 * A missing value is an empty field, never invented.
 */
export function buildSnapshot(location: GbpLocation): ListingSnapshotData {
  const address = location.address;
  const addressParts = address
    ? [
        ...address.lines,
        address.locality ?? "",
        address.region ?? "",
        address.postalCode ?? "",
      ].filter((part) => part.trim().length > 0)
    : [];

  const categories = location.categories;
  const additionalIds = categories.additional.map((c) => c.id).sort();
  const categoriesKey =
    categories.primary || additionalIds.length > 0
      ? `${categories.primary?.id ?? ""}|${additionalIds.join(",")}`
      : null;
  const categoriesDisplay = [
    categories.primary ? `Main: ${categories.primary.displayName}` : null,
    categories.additional.length > 0
      ? `Also: ${categories.additional.map((c) => c.displayName).join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join("; ");

  const serviceKeys = [
    ...new Set(location.serviceNames.map((name) => collapse(name).toLowerCase())),
  ]
    .filter(Boolean)
    .sort();

  return {
    title: field(
      location.title ? collapse(location.title).toLowerCase() : null,
      location.title ? collapse(location.title) : null
    ),
    address: field(
      addressParts.length > 0 ? addressKey(addressParts) : null,
      addressParts.length > 0 ? addressParts.join(", ") : null
    ),
    phone: field(
      location.primaryPhone ? phoneKey(location.primaryPhone) : null,
      location.primaryPhone
    ),
    website: field(
      location.websiteUri ? websiteKey(location.websiteUri) : null,
      location.websiteUri
    ),
    description: field(
      location.description ? collapse(location.description) : null,
      location.description ? collapse(location.description) : null
    ),
    hours: field(
      location.regularHours ? regularHoursKey(location.regularHours) : null,
      location.regularHours ? formatRegularHours(location.regularHours) : null
    ),
    categories: withData(field(categoriesKey, categoriesDisplay || null), {
      primary: categories.primary
        ? { id: categories.primary.id, name: categories.primary.displayName }
        : null,
      additional: categories.additional.map((c) => ({ id: c.id, name: c.displayName })),
    } satisfies CategoriesData),
    services: withData(
      field(
        serviceKeys.length > 0 ? serviceKeys.join("\n") : null,
        location.serviceNames.length > 0 ? location.serviceNames.join(", ") : null
      ),
      location.serviceNames.slice(0, MAX_SERVICE_NAMES).map((name) => collapse(name).slice(0, 200))
    ),
  };
}

/** Attach structured data to a non-empty field (an empty field stays empty). */
function withData(value: SnapshotField, data: SnapshotJson): SnapshotField {
  return value.key === null ? value : { ...value, data };
}

const categoriesDataSchema = z.object({
  primary: z.object({ id: z.string(), name: z.string() }).nullable(),
  additional: z.array(z.object({ id: z.string(), name: z.string() })).max(20),
});

/** Stored categories data, or null when absent or not that shape (older rows, other fields). */
export function parseCategoriesData(raw: unknown): CategoriesData | null {
  const parsed = categoriesDataSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Stored service names, or null when absent or not a list of names. */
export function parseServicesData(raw: unknown): string[] | null {
  const parsed = z.array(z.string().min(1).max(200)).max(MAX_SERVICE_NAMES).safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const snapshotFieldSchema = z.object({
  key: z.string().nullable(),
  display: z.string().nullable(),
  // Re-read by `parseCategoriesData` / `parseServicesData`, which check the shape.
  data: z.custom<SnapshotJson>((value) => value !== undefined).optional(),
});

const snapshotSchema = z.object({
  title: snapshotFieldSchema,
  address: snapshotFieldSchema,
  phone: snapshotFieldSchema,
  website: snapshotFieldSchema,
  description: snapshotFieldSchema,
  hours: snapshotFieldSchema,
  categories: snapshotFieldSchema,
  services: snapshotFieldSchema,
});

/**
 * Read a stored snapshot back. Null when it does not have every watched field
 * (an older shape): the caller then starts a fresh baseline rather than
 * reporting every field as changed.
 */
export function parseSnapshot(raw: unknown): ListingSnapshotData | null {
  const parsed = snapshotSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
