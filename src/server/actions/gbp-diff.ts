import type { FindingSeverity } from "@/generated/prisma/enums";
import {
  GBP_FIELD_LABEL,
  parseCategoryValue,
  parseFieldValue,
  parseServiceValue,
  serializeCategoryValue,
  serializeServiceValue,
  serializeServicesCurrent,
  type GbpField,
} from "@/server/actions/payload";
import {
  formatRegularHours,
  parseRegularHours,
  regularHoursKey,
  serializeRegularHours,
} from "@/server/business/hours";
import { normalizePhone } from "@/server/business/contact-format";
import type {
  GbpCategorySet,
  GbpRegularHours,
  GbpVerification,
} from "@/server/channels/gbp/types";

/** The canonical (FoundNearBy) side of the comparison. */
export type CanonicalContact = {
  description: string | null;
  website: string | null;
  phone: string | null;
  regularHours: GbpRegularHours | null;
  /** The owner's services (name, optional description), in their order. */
  services: readonly { name: string; description: string | null }[];
};

/** The channel side, as read back from the provider. */
export type RemoteContact = {
  description: string | null;
  websiteUri: string | null;
  primaryPhone: string | null;
  regularHours: GbpRegularHours | null;
  /** Primary and additional categories, with Google ids. */
  categories: GbpCategorySet;
  /** Free-form service names already on the listing. */
  serviceNames: readonly string[];
  /** Services Google predefines for the main category (never duplicated as free-form). */
  predefinedServiceNames: readonly string[];
  /** Whether Google lets this listing edit its services; null when not reported. */
  canModifyServices: boolean | null;
  /**
   * Fields Google users or other sources changed that the owner has not reviewed (for example
   * `serviceItems`). While `serviceItems` is here the services shown on Google include ones the
   * owner never wrote, so no services write is proposed.
   */
  unreviewedGoogleUpdates?: readonly string[];
  /** Voice-of-merchant; used to refresh ChannelProfile.listingVerification. */
  verification: GbpVerification;
  placeId: string | null;
};

/** One proposed change: make Google match the canonical profile. */
export type GbpSuggestion = {
  field: GbpField;
  /** What Google should say (the canonical value). */
  value: string;
  /** What Google says now, or null when empty. */
  current: string | null;
  title: string;
  detail: string;
  severity: FindingSeverity;
};

/** Trim and collapse runs of whitespace (the comparison form of free text). */
export function collapse(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/** Compare websites by host + path, ignoring scheme, `www.` and a trailing slash. */
export function websiteKey(raw: string): string {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return `${host}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

/** Compare phones as E.164 when they parse, else by digits. */
export function phoneKey(raw: string): string {
  return normalizePhone(raw) ?? raw.replace(/\D/g, "");
}

/** The listing's categories as an action value (names included for display). */
export function remoteCategoryValue(remote: RemoteContact): string | null {
  const { primary, additional } = remote.categories;
  if (!primary) return null;
  return serializeCategoryValue({
    primary: { id: primary.id, name: primary.displayName },
    additional: additional.map((c) => ({ id: c.id, name: c.displayName })),
  });
}

/** Same primary and the same set of additional categories (order does not matter). */
function sameCategories(value: string, remote: RemoteContact): boolean {
  const want = parseCategoryValue(value);
  const { primary, additional } = remote.categories;
  if (!want || !primary || want.primary.id !== primary.id) return false;
  const have = new Set(additional.map((c) => c.id));
  return (
    want.additional.length === have.size &&
    want.additional.every((c) => have.has(c.id))
  );
}

/** Compare service names ignoring case and extra spaces. */
function serviceKey(name: string): string {
  return collapse(name).toLowerCase();
}

/** Names already "on Google" for services: free-form labels plus the category's predefined ones. */
function remoteServiceKeys(remote: RemoteContact): Set<string> {
  return new Set(
    [...remote.serviceNames, ...remote.predefinedServiceNames].map(serviceKey)
  );
}

function remoteValue(field: GbpField, remote: RemoteContact): string | null {
  // Attributes are not part of the contact read; they are confirmed through getAttributes.
  if (field === "attributes") return null;
  if (field === "services") return serializeServicesCurrent(remote.serviceNames);
  if (field === "categories") return remoteCategoryValue(remote);
  if (field === "description") return remote.description;
  if (field === "website") return remote.websiteUri;
  if (field === "phone") return remote.primaryPhone;
  return remote.regularHours
    ? serializeRegularHours(remote.regularHours)
    : null;
}

/**
 * What Google says now for a phone, website or opening hours, as the proposal's `current` text
 * (hours as the short readable summary, the others as Google writes them). Null when Google has none.
 */
export function remoteCurrentForProposal(
  field: "phone" | "website" | "hours",
  remote: RemoteContact
): string | null {
  if (field === "hours") {
    return remote.regularHours ? formatRegularHours(remote.regularHours) : null;
  }
  return remoteValue(field, remote);
}

/**
 * Does Google already say `value` for this field? Formatting-only differences
 * ("www.", a trailing slash, spaces in a phone) are not differences, so owners
 * are never asked to approve a no-op. Also used as the read-back check.
 */
export function remoteMatches(
  field: GbpField,
  value: string,
  remote: RemoteContact
): boolean {
  // Attributes are not in the contact read, so this check can never confirm them.
  if (field === "attributes") return false;
  if (field === "categories") return sameCategories(value, remote);
  if (field === "services") {
    // Done when every service we meant to add is on the listing (or predefined there).
    const want = parseServiceValue(value);
    if (!want) return false;
    const have = remoteServiceKeys(remote);
    return want.add.every((service) => have.has(serviceKey(service.name)));
  }
  if (field === "hours") {
    const want = parseRegularHours(value);
    const have = remote.regularHours;
    if (!want || !have) return false;
    return regularHoursKey(want) === regularHoursKey(have);
  }

  const current = remoteValue(field, remote);
  if (current === null) return false;
  if (field === "description") return collapse(current) === collapse(value);
  if (field === "website") return websiteKey(current) === websiteKey(value);
  return phoneKey(current) === phoneKey(value);
}

const COPY: Record<Exclude<GbpField, "categories" | "services" | "attributes">, { missing: string; differs: string; severity: FindingSeverity }> = {
  description: {
    missing: "Your Google profile has no description. Add the one from your profile.",
    differs: "Your Google description is different from your FoundNearBy profile.",
    severity: "MEDIUM",
  },
  website: {
    missing: "Your Google profile has no website. Add the one from your profile.",
    differs: "Your Google website is different from your FoundNearBy profile.",
    severity: "MEDIUM",
  },
  phone: {
    missing: "Your Google profile has no phone number. Add the one from your profile.",
    differs: "Your Google phone number is different from your FoundNearBy profile.",
    severity: "HIGH",
  },
  hours: {
    missing: "Your Google profile has no opening hours. Add the ones from your profile.",
    differs: "Your Google opening hours are different from your FoundNearBy profile.",
    severity: "MEDIUM",
  },
};

/**
 * Compare the canonical profile with the channel and propose the changes that
 * would make the channel match. The canonical profile is the source of truth;
 * a field the owner never filled in produces nothing (we never blank or invent
 * a Google value), and an invalid canonical value is skipped, not sent.
 */
export function detectGbpSuggestions(
  canonical: CanonicalContact,
  remote: RemoteContact
): GbpSuggestion[] {
  const suggestions: GbpSuggestion[] = [];

  const scalar: {
    field: Exclude<GbpField, "hours" | "categories" | "services" | "attributes">;
    raw: string | null;
  }[] = [
    { field: "phone", raw: canonical.phone },
    { field: "website", raw: canonical.website },
    { field: "description", raw: canonical.description },
  ];

  for (const { field, raw } of scalar) {
    if (!raw) continue;
    const parsed = parseFieldValue(field, raw);
    if (!parsed.ok) continue;
    if (remoteMatches(field, parsed.value, remote)) continue;

    const current = remoteValue(field, remote);
    suggestions.push({
      field,
      value: parsed.value,
      current,
      title: `Update ${GBP_FIELD_LABEL[field].toLowerCase()} on Google`,
      detail: current ? COPY[field].differs : COPY[field].missing,
      severity: COPY[field].severity,
    });
  }

  if (canonical.regularHours) {
    const value = serializeRegularHours(canonical.regularHours);
    if (!remoteMatches("hours", value, remote)) {
      const current = remote.regularHours
        ? formatRegularHours(remote.regularHours)
        : null;
      suggestions.push({
        field: "hours",
        value,
        current,
        title: `Update ${GBP_FIELD_LABEL.hours.toLowerCase()} on Google`,
        detail: current ? COPY.hours.differs : COPY.hours.missing,
        severity: COPY.hours.severity,
      });
    }
  }

  const services = detectServiceSuggestion(canonical, remote);
  if (services) suggestions.push(services);

  return suggestions;
}

/** Most services one proposal carries (one approval = one write); the rest follow next run. */
const SERVICES_PER_PROPOSAL = 30;

/**
 * Propose the owner's services that are not on Google yet, as ONE add-only
 * action (ADR 0026). It never proposes removing anything: a service that exists
 * only on Google may be one the owner added there. Nothing is proposed when
 * Google says the listing cannot edit services, when it has no main category
 * to file a free-form service under, or when every service is already there
 * (a name predefined for the category counts as there).
 */
function detectServiceSuggestion(
  canonical: CanonicalContact,
  remote: RemoteContact
): GbpSuggestion | null {
  if (remote.canModifyServices === false) return null;
  if (!remote.categories.primary) return null;
  // Google published services the owner has not reviewed: adding to the owner's own list could
  // replace them, so propose nothing until the owner has reviewed them on Google.
  if (remote.unreviewedGoogleUpdates?.includes("serviceItems")) return null;

  const have = remoteServiceKeys(remote);
  const seen = new Set<string>();
  const missing: { name: string; description?: string }[] = [];
  for (const service of canonical.services) {
    const name = collapse(service.name);
    const key = serviceKey(name);
    if (!name || have.has(key) || seen.has(key)) continue;
    seen.add(key);
    const description = service.description?.trim();
    missing.push(description ? { name, description } : { name });
  }
  const add = missing.slice(0, SERVICES_PER_PROPOSAL);
  const value = parseServiceValue(JSON.stringify({ add }));
  if (!value) return null;

  return {
    field: "services",
    value: serializeServiceValue(value),
    current: serializeServicesCurrent(remote.serviceNames),
    title: "Add your services on Google",
    detail:
      value.add.length === 1
        ? "1 of your services is not on your Google profile. Review it, then approve."
        : `${value.add.length} of your services are not on your Google profile. Untick any you do not want, then approve.`,
    severity: "MEDIUM",
  };
}

/** Stable recommendation key per field, so re-detection updates one row. */
export function recommendationKey(field: GbpField): string {
  return `gbp.sync.${field}`;
}
