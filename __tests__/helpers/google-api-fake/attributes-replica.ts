/**
 * The offline replica's attribute endpoints (ADR 0030). They enforce what real
 * Google enforces, so the real client and the owner flows run unchanged against
 * them: a listing's attributes are read from `locations/{id}/attributes`, the
 * valid ones come from `attributes?parent=locations/{id}` (and Google refuses
 * region, language or category together with `parent`), and an update touches
 * ONLY the attributes in `attributeMask` (an attribute in the mask with no entry
 * is removed, an entry not in the mask is ignored). Test data only.
 */

type Json = Record<string, unknown>;

type Responder = {
  json: (status: number, body: unknown) => Response;
  error: (status: number, code: string, message: string) => Response;
};

/** Attributes the replica says every listing may have, in Google's metadata shape. */
export const LOCAL_ATTRIBUTE_CATALOG: readonly Json[] = [
  { parent: "attributes/pay_mobile_nfc", valueType: "BOOL", displayName: "Mobile payments: NFC", groupDisplayName: "Payments" },
  { parent: "attributes/requires_cash_only", valueType: "BOOL", displayName: "Cash only", groupDisplayName: "Payments" },
  {
    parent: "attributes/pay_credit_card_types_accepted",
    valueType: "REPEATED_ENUM",
    repeatable: true,
    displayName: "Credit cards accepted",
    groupDisplayName: "Payments",
    valueMetadata: [
      { value: "visa", displayName: "Visa" },
      { value: "mastercard", displayName: "Mastercard" },
      { value: "american_express", displayName: "American Express" },
      { value: "rupay", displayName: "RuPay" },
    ],
  },
  { parent: "attributes/wheelchair_accessible_entrance", valueType: "BOOL", displayName: "Wheelchair-accessible entrance", groupDisplayName: "Accessibility" },
  {
    parent: "attributes/wi_fi",
    valueType: "ENUM",
    displayName: "Wi-Fi",
    groupDisplayName: "Amenities",
    valueMetadata: [
      { value: "free_wi_fi", displayName: "Free Wi-Fi" },
      { value: "paid_wi_fi", displayName: "Paid Wi-Fi" },
      { value: "no_wi_fi", displayName: "No Wi-Fi" },
    ],
  },
  { parent: "attributes/url_menu", valueType: "URL", displayName: "Menu link", groupDisplayName: "Service options" },
  { parent: "attributes/is_owned_by_women", valueType: "BOOL", displayName: "Women-owned", groupDisplayName: "Identifies as" },
  { parent: "attributes/has_delivery_legacy", valueType: "BOOL", displayName: "Delivery (old)", groupDisplayName: "Service options", deprecated: true },
];

const DEFAULT_ATTRIBUTES: readonly Json[] = [
  { name: "attributes/wi_fi", valueType: "ENUM", values: ["free_wi_fi"] },
  { name: "attributes/pay_mobile_nfc", valueType: "BOOL", values: [true] },
];

function metaFor(id: string): Json | undefined {
  return LOCAL_ATTRIBUTE_CATALOG.find((m) => m.parent === id);
}

function optionsOf(meta: Json): string[] {
  return ((meta.valueMetadata as { value: string }[] | undefined) ?? []).map((o) => o.value);
}

/** Why Google would refuse this entry for its attribute, or null; returns the stored form when fine. */
function checkEntry(meta: Json, entry: Json): { problem: string } | { stored: Json } {
  const name = String(meta.parent);
  const type = meta.valueType as string;
  const allowedKeys: Record<string, string[]> = {
    BOOL: ["name", "values"],
    ENUM: ["name", "values"],
    REPEATED_ENUM: ["name", "repeatedEnumValue"],
    URL: ["name", "uriValues"],
  };
  const unknownKey = Object.keys(entry).find((k) => !allowedKeys[type].includes(k));
  if (unknownKey) return { problem: `Unknown name "${unknownKey}" for ${name}.` };

  if (type === "BOOL") {
    const values = entry.values;
    if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== "boolean") {
      return { problem: `${name} needs exactly one true or false value.` };
    }
    return { stored: { name, valueType: type, values } };
  }
  if (type === "ENUM") {
    const values = entry.values;
    if (!Array.isArray(values) || values.length !== 1 || !optionsOf(meta).includes(String(values[0]))) {
      return { problem: `${name} needs exactly one of its listed choices.` };
    }
    return { stored: { name, valueType: type, values } };
  }
  if (type === "REPEATED_ENUM") {
    const repeated = entry.repeatedEnumValue as { setValues?: unknown; unsetValues?: unknown } | undefined;
    const set = repeated?.setValues;
    const unset = repeated?.unsetValues ?? [];
    const allowed = optionsOf(meta);
    if (
      !Array.isArray(set) ||
      !Array.isArray(unset) ||
      !set.every((v) => allowed.includes(String(v))) ||
      !unset.every((v) => allowed.includes(String(v))) ||
      set.some((v) => unset.includes(v))
    ) {
      return { problem: `${name} needs choices from its listed ones, none both set and unset.` };
    }
    return {
      stored: {
        name,
        valueType: type,
        repeatedEnumValue: { setValues: set, ...(unset.length > 0 ? { unsetValues: unset } : {}) },
      },
    };
  }
  const uris = entry.uriValues;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    !uris.every((u) => typeof (u as { uri?: unknown })?.uri === "string" && /^https:\/\//.test((u as { uri: string }).uri))
  ) {
    return { problem: `${name} needs an https link.` };
  }
  return { stored: { name, valueType: type, uriValues: uris } };
}

/**
 * Build the replica's attribute routes. Returns a handler that answers an
 * attribute request, or null when the request is not about attributes (so the
 * caller carries on). State lives per replica instance, like the profile fields.
 */
export function createAttributesRoutes(
  isKnownLocation: (name: string) => boolean,
  respond: Responder
): (url: URL, init?: RequestInit) => Promise<Response | null> {
  const state = new Map<string, Json[]>();
  const attributesOf = (location: string): Json[] =>
    state.get(location) ?? DEFAULT_ATTRIBUTES.map((a) => ({ ...a }));

  return async (url, init) => {
    const method = init?.method ?? "GET";

    if (url.pathname === "/v1/attributes") {
      if (method !== "GET") return respond.error(405, "METHOD_NOT_ALLOWED", "Only GET is supported here.");
      const p = url.searchParams;
      const parent = p.get("parent");
      if (parent) {
        // Google: with `parent`, region, language, category and showAll must not be set.
        if (["categoryName", "regionCode", "languageCode", "showAll"].some((k) => p.has(k))) {
          return respond.error(400, "INVALID_ARGUMENT", "parent cannot be combined with categoryName, regionCode, languageCode or showAll.");
        }
        if (!isKnownLocation(parent)) return respond.error(404, "NOT_FOUND", "Requested entity was not found.");
      } else if (!p.get("categoryName") || !p.get("regionCode")) {
        return respond.error(400, "INVALID_ARGUMENT", "categoryName and regionCode are required without parent.");
      }
      return respond.json(200, { attributeMetadata: LOCAL_ATTRIBUTE_CATALOG });
    }

    const target = /^\/v1\/(locations\/[\w-]+)\/attributes$/.exec(url.pathname)?.[1];
    if (!target) return null;
    if (!isKnownLocation(target)) return respond.error(404, "NOT_FOUND", "Requested entity was not found.");

    if (method === "GET") {
      return respond.json(200, { name: `${target}/attributes`, attributes: attributesOf(target) });
    }
    if (method !== "PATCH") {
      return respond.error(405, "METHOD_NOT_ALLOWED", "Only GET and PATCH are supported here.");
    }

    const mask = url.searchParams.get("attributeMask")?.trim();
    if (!mask) return respond.error(400, "INVALID_ARGUMENT", "Missing required field: attributeMask.");
    const ids = mask.split(",").map((id) => id.trim());
    let body: Json;
    try {
      body = JSON.parse(String(init?.body ?? "")) as Json;
    } catch {
      return respond.error(400, "INVALID_ARGUMENT", "Request body is not valid JSON.");
    }
    const entries = (Array.isArray(body.attributes) ? body.attributes : []) as Json[];

    let next = attributesOf(target);
    for (const id of ids) {
      const meta = metaFor(id);
      if (!meta) return respond.error(400, "INVALID_ARGUMENT", `Unknown or invalid attribute in attributeMask: ${id}.`);
      const entry = entries.find((e) => e.name === id);
      // Deprecated attributes are accepted but changes are not saved (Google).
      if (meta.deprecated) continue;
      if (!entry) {
        // In the mask with no entry: the attribute is removed.
        next = next.filter((a) => a.name !== id);
        continue;
      }
      const checked = checkEntry(meta, entry);
      if ("problem" in checked) return respond.error(400, "INVALID_ARGUMENT", checked.problem);
      next = [...next.filter((a) => a.name !== id), checked.stored];
    }
    state.set(target, next);
    return respond.json(200, { name: `${target}/attributes`, attributes: next });
  };
}
