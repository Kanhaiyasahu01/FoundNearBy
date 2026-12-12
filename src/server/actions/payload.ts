import { z } from "zod";
import {
  displayAttributeValue,
  displayAttributesCurrent,
  parseAttributeValue,
  serializeAttributeValue,
} from "@/server/actions/attribute-payload";
import {
  formatRegularHours,
  parseRegularHours,
  serializeRegularHours,
} from "@/server/business/hours";
import { normalizePhone, normalizeWebsite } from "@/server/business/contact-format";
import { checkServiceDescription } from "@/server/guardrails/service-description";
import type { GuardrailPack } from "@/server/guardrails/types";
import {
  GBP_CATEGORY_ID_PATTERN,
  GBP_MAX_ADDITIONAL_CATEGORIES,
  GBP_MAX_NEW_SERVICES_PER_WRITE,
  GBP_SERVICE_DESCRIPTION_MAX,
  GBP_SERVICE_NAME_MAX,
  type GbpLocationPatch,
} from "@/server/channels/gbp/types";

/** The profile fields a GBP update action can change. One action = one field. */
export const GBP_FIELDS = [
  "description",
  "website",
  "phone",
  "hours",
  "categories",
  "services",
  "attributes",
] as const;
export type GbpField = (typeof GBP_FIELDS)[number];

/**
 * Fields detection compares against the canonical profile. Categories and
 * attributes are owner-started (ADR 0025, ADR 0030) and have no canonical copy:
 * detection must never list them as "checked", or it would close the owner's
 * pending action for them.
 */
export const GBP_DETECTABLE_FIELDS = GBP_FIELDS.filter(
  (field): field is Exclude<GbpField, "categories" | "attributes"> =>
    field !== "categories" && field !== "attributes"
);

/** What an owner sees for a field. */
export const GBP_FIELD_LABEL: Record<GbpField, string> = {
  description: "Description",
  website: "Website",
  phone: "Phone number",
  hours: "Opening hours",
  categories: "Categories",
  services: "Services",
  attributes: "Business attributes",
};

/** Google's description limit is 750; the canonical profile already caps at 600. */
const DESCRIPTION_MAX = 750;

/** What a stored action payload looks like. `current` is the value on Google when we looked. */
export const gbpActionPayloadSchema = z.object({
  field: z.enum(GBP_FIELDS),
  value: z.string().min(1),
  current: z.string().nullable(),
});
export type GbpActionPayload = z.infer<typeof gbpActionPayloadSchema>;

/** What the owner approved: the exact value to send, nothing else. */
export const approvedPayloadSchema = z.object({
  field: z.enum(GBP_FIELDS),
  value: z.string().min(1),
});
export type ApprovedPayload = z.infer<typeof approvedPayloadSchema>;

const categoryRef = z.object({
  id: z.string().regex(GBP_CATEGORY_ID_PATTERN),
  name: z.string().trim().min(1).max(120),
});

/** The value of a `categories` action: the WHOLE set to write (ADR 0025). */
export const categoryValueSchema = z.object({
  primary: categoryRef,
  additional: z.array(categoryRef).max(GBP_MAX_ADDITIONAL_CATEGORIES),
});
export type CategoryValue = z.infer<typeof categoryValueSchema>;

/**
 * Parse and normalise a stored category value: the primary is never repeated
 * among the additional ones and duplicates are dropped. Null when invalid.
 */
export function parseCategoryValue(raw: string): CategoryValue | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = categoryValueSchema.safeParse(json);
  if (!parsed.success) return null;
  const seen = new Set([parsed.data.primary.id]);
  const additional = parsed.data.additional.filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  return { primary: parsed.data.primary, additional };
}

/** The stored form of a category value (JSON). */
export function serializeCategoryValue(value: CategoryValue): string {
  return JSON.stringify(value);
}

const serviceRef = z.object({
  name: z.string().trim().min(1).max(GBP_SERVICE_NAME_MAX),
  description: z.string().trim().min(1).max(GBP_SERVICE_DESCRIPTION_MAX).optional(),
  /**
   * Where the name came from. `google_list`: one of the services Google lists for the business's category,
   * offered to the owner to TICK (nothing is claimed for them). Absent: the owner's own service. Older
   * proposals have neither field and read exactly as before.
   */
  source: z.enum(["google_list"]).optional(),
  /** A short quote from the owner's own profile text that backs this service (shown to the owner). */
  evidence: z.string().trim().min(1).max(200).optional(),
});

/** The value of a `services` action: the services to ADD (never a full list, ADR 0026). */
export const serviceValueSchema = z.object({
  add: z.array(serviceRef).min(1).max(GBP_MAX_NEW_SERVICES_PER_WRITE),
});
export type ServiceValue = z.infer<typeof serviceValueSchema>;

/** Same name once, ignoring case and extra spaces. */
function serviceKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Parse and normalise a stored services value: names are trimmed, a repeated
 * name (ignoring case) is kept once. Null when invalid or empty.
 */
export function parseServiceValue(raw: string): ServiceValue | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = serviceValueSchema.safeParse(json);
  if (!parsed.success) return null;
  const seen = new Set<string>();
  const add = parsed.data.add.filter((service) => {
    const key = serviceKey(service.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { add };
}

/** The stored form of a services value (JSON). */
export function serializeServiceValue(value: ServiceValue): string {
  return JSON.stringify(value);
}

/** What an existing listing's services looked like when a services action was made (its `current`). */
export function serializeServicesCurrent(names: readonly string[]): string {
  return JSON.stringify({ names: [...names].sort((a, b) => a.localeCompare(b)) });
}

/** Names from a services `current` value; null when it is not one. */
export function servicesCurrentNames(raw: string): string[] | null {
  try {
    const parsed = z.object({ names: z.array(z.string()) }).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.names : null;
  } catch {
    return null;
  }
}

/** One ticked row of the services approval screen: its position, and the description as typed there. */
export type ServicePick = {
  /** Position in the proposal (0-based). Names are never taken from the form. */
  index: number;
  /** The description text in the box; omit to keep the proposed one. Blank clears it. */
  description?: string | null;
};

export type ChooseServicesResult =
  | {
      ok: true;
      /** The approved value: only ticked services, with their checked descriptions. */
      value: string;
      /** What to remember on the owner's own profile (description or null to clear). */
      descriptions: { name: string; description: string | null }[];
    }
  | { ok: false; error: string };

/**
 * Turn the ticked rows of the approval screen into the approved value. Rows are
 * identified by position in the proposal, so a forged form can add no service
 * the proposal did not contain. Each description (as edited) must pass
 * `checkServiceDescription` for the business's category pack; the first failure
 * names its service. An index that is out of range or repeated is ignored.
 */
export function chooseServices(
  proposedValue: string,
  picks: readonly ServicePick[],
  pack: GuardrailPack
): ChooseServicesResult {
  const proposed = parseServiceValue(proposedValue);
  if (!proposed) return { ok: false, error: "These services could not be read." };

  const byIndex = new Map<number, ServicePick>();
  for (const pick of picks) {
    if (Number.isInteger(pick.index) && pick.index >= 0 && pick.index < proposed.add.length) {
      byIndex.set(pick.index, pick);
    }
  }

  const add: ServiceValue["add"] = [];
  const descriptions: { name: string; description: string | null }[] = [];
  for (const [index, service] of proposed.add.entries()) {
    const pick = byIndex.get(index);
    if (!pick) continue;
    const typed = pick.description === undefined ? service.description ?? "" : pick.description ?? "";
    const checked = checkServiceDescription(typed, pack);
    if (!checked.ok) return { ok: false, error: `${service.name}: ${checked.error}` };
    add.push(
      checked.text ? { name: service.name, description: checked.text } : { name: service.name }
    );
    descriptions.push({ name: service.name, description: checked.text || null });
  }
  if (add.length === 0) return { ok: false, error: "Tick at least one service to add." };
  return { ok: true, value: serializeServiceValue({ add }), descriptions };
}

export type FieldValueResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Validate and normalise an owner-typed value for one field, so an edited
 * approval is held to the same rules as the profile form. Hours values are
 * JSON (`GbpRegularHours`); the UI may show a human summary separately.
 */
export function parseFieldValue(field: GbpField, raw: string): FieldValueResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "This can't be empty" };

  switch (field) {
    case "description":
      return trimmed.length <= DESCRIPTION_MAX
        ? { ok: true, value: trimmed }
        : { ok: false, error: `Keep this under ${DESCRIPTION_MAX} characters` };
    case "website": {
      const value = normalizeWebsite(trimmed);
      return value
        ? { ok: true, value }
        : { ok: false, error: "Enter a valid website, e.g. mysalon.in" };
    }
    case "phone": {
      const value = normalizePhone(trimmed);
      return value
        ? { ok: true, value }
        : { ok: false, error: "Enter a valid phone number, e.g. 98765 43210" };
    }
    case "categories": {
      const categories = parseCategoryValue(trimmed);
      return categories
        ? { ok: true, value: serializeCategoryValue(categories) }
        : { ok: false, error: "These categories look invalid. Start again from your profile." };
    }
    case "services": {
      const services = parseServiceValue(trimmed);
      return services
        ? { ok: true, value: serializeServiceValue(services) }
        : { ok: false, error: "Choose at least one service to add." };
    }
    case "attributes": {
      const attributes = parseAttributeValue(trimmed);
      return attributes
        ? { ok: true, value: serializeAttributeValue(attributes) }
        : { ok: false, error: "These attributes look invalid. Start again from your profile." };
    }
    case "hours": {
      const hours = parseRegularHours(trimmed);
      return hours
        ? { ok: true, value: serializeRegularHours(hours) }
        : {
            ok: false,
            error: "Opening hours look invalid. Re-run Check my Google profile.",
          };
    }
  }
}

/** Map an approved payload to the provider-neutral write contract. */
export function toLocationPatch(payload: ApprovedPayload): GbpLocationPatch {
  switch (payload.field) {
    case "description":
      return { description: payload.value };
    case "website":
      return { websiteUri: payload.value };
    case "phone":
      return { primaryPhone: payload.value };
    case "hours": {
      const hours = parseRegularHours(payload.value);
      if (!hours) throw new Error("Approved hours payload failed validation");
      return { regularHours: hours };
    }
    case "services": {
      const services = parseServiceValue(payload.value);
      if (!services) throw new Error("Approved services payload failed validation");
      return { addServices: services.add };
    }
    case "attributes":
      // Attributes have their own provider call and read-back (`toAttributePatch`).
      throw new Error("Attributes are sent through updateAttributes, not updateLocation");
    case "categories": {
      const categories = parseCategoryValue(payload.value);
      if (!categories) throw new Error("Approved categories payload failed validation");
      return {
        categories: {
          primaryId: categories.primary.id,
          additionalIds: categories.additional.map((c) => c.id),
        },
      };
    }
  }
}

/** Owner-facing display for a stored field value (hours JSON → readable). */
export function displayFieldValue(field: GbpField, value: string): string {
  if (field === "attributes") {
    // The proposal ("what we will send") or the stored "on Google now" side.
    return displayAttributeValue(value) ?? displayAttributesCurrent(value) ?? value;
  }
  if (field === "services") {
    const services = parseServiceValue(value);
    if (services) {
      return services.add
        .map((s) => (s.description ? `${s.name}: ${s.description}` : s.name))
        .join("\n");
    }
    // The "current" side of a services action: what is already on Google.
    const current = servicesCurrentNames(value);
    return current ? (current.length > 0 ? current.join(", ") : "No services yet") : value;
  }
  if (field === "categories") {
    const categories = parseCategoryValue(value);
    if (!categories) return value;
    const also = categories.additional.map((c) => c.name);
    return also.length > 0
      ? `Main: ${categories.primary.name}\nAlso: ${also.join(", ")}`
      : `Main: ${categories.primary.name}`;
  }
  if (field !== "hours") return value;
  const hours = parseRegularHours(value);
  return hours ? formatRegularHours(hours) : value;
}
