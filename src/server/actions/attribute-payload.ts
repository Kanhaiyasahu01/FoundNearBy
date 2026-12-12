import { z } from "zod";
import {
  GBP_ATTRIBUTE_ID_PATTERN,
  GBP_MAX_ATTRIBUTE_CHANGES,
  type GbpAttributePatch,
  type GbpAttributeValue,
} from "@/server/channels/gbp/types";

/**
 * The stored form of an `attributes` action (ADR 0030). The value is the owner's
 * PARTIAL change: attributes to set and ids to remove, nothing else. Labels are
 * kept so the approval screen reads in plain words without calling Google.
 */
const storedAttributeSchema = z.object({
  id: z.string().regex(GBP_ATTRIBUTE_ID_PATTERN),
  label: z.string().trim().min(1).max(160),
  valueType: z.enum(["BOOL", "ENUM", "REPEATED_ENUM", "URL"]),
  bool: z.boolean().nullable(),
  choices: z.array(z.string().min(1).max(120)).max(60),
  unsetChoices: z.array(z.string().min(1).max(120)).max(60),
  uris: z.array(z.string().url().max(2000)).max(10),
  /** Option value to display name, for the choices shown. */
  choiceLabels: z.record(z.string(), z.string().max(160)),
});
export type StoredAttribute = z.infer<typeof storedAttributeSchema>;

/** The whole stored value: attributes to set and attributes to remove. */
export const attributeValueSchema = z.object({
  set: z.array(storedAttributeSchema).max(GBP_MAX_ATTRIBUTE_CHANGES),
  unset: z
    .array(
      z.object({
        id: z.string().regex(GBP_ATTRIBUTE_ID_PATTERN),
        label: z.string().trim().min(1).max(160),
      })
    )
    .max(GBP_MAX_ATTRIBUTE_CHANGES),
});
export type AttributeValue = z.infer<typeof attributeValueSchema>;

/**
 * Parse and normalise a stored attributes value. Null when invalid, empty, or
 * when an id is both set and removed or repeated.
 */
export function parseAttributeValue(raw: string): AttributeValue | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = attributeValueSchema.safeParse(json);
  if (!parsed.success) return null;
  const ids = [...parsed.data.set.map((a) => a.id), ...parsed.data.unset.map((a) => a.id)];
  if (ids.length === 0 || new Set(ids).size !== ids.length) return null;
  return parsed.data;
}

/** The stored form of an attributes value (JSON). */
export function serializeAttributeValue(value: AttributeValue): string {
  return JSON.stringify(value);
}

/**
 * What Google showed for the touched attributes when the action was made (its
 * `current`). An attribute that was not set on Google is simply absent here.
 */
const attributeCurrentSchema = z.object({
  attributes: z.array(storedAttributeSchema).max(200),
  /**
   * The change that was still on its way when this one was built on top of it.
   * Once that change lands, Google shows ITS values for the attributes it
   * carried, which is a valid starting point for this action too.
   */
  carried: attributeValueSchema.optional(),
});
export type AttributesCurrent = z.infer<typeof attributeCurrentSchema>;

/** The stored form of the "on Google now" side of an attributes action (JSON). */
export function serializeAttributesCurrent(
  values: readonly StoredAttribute[],
  carried?: AttributeValue | null
): string {
  return JSON.stringify(carried ? { attributes: values, carried } : { attributes: values });
}

/** The stored "on Google now" side with the change it was built on; null when it is not one. */
export function parseAttributesCurrentFull(raw: string): AttributesCurrent | null {
  try {
    const parsed = attributeCurrentSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The attributes in a stored "on Google now" value; null when it is not one. */
export function parseAttributesCurrent(raw: string): StoredAttribute[] | null {
  return parseAttributesCurrentFull(raw)?.attributes ?? null;
}

/**
 * Was an attribute this change touches edited on Google since the owner saw it?
 * Starting points that are fine: what Google showed when the change was proposed
 * (absent counts), or, for an attribute carried over from a change that was still
 * on its way, the value that change sets (or absent, if it removes it). Anything
 * else means someone edited it, and sending would silently undo that edit.
 * Untouched attributes are never compared.
 */
export function touchedAttributeChanged(
  approved: AttributeValue,
  seen: AttributesCurrent,
  now: readonly Pick<GbpAttributeValue, "id" | "valueType" | "bool" | "choices" | "unsetChoices" | "uris">[]
): boolean {
  const nowById = new Map(now.map((item) => [item.id, attributeValueKey(item, true)]));
  const before = new Map(seen.attributes.map((item) => [item.id, attributeValueKey(item, true)]));
  const carriedSet = new Map((seen.carried?.set ?? []).map((item) => [item.id, attributeValueKey(item, true)]));
  const carriedUnset = new Set((seen.carried?.unset ?? []).map((item) => item.id));

  return [...approved.set.map((a) => a.id), ...approved.unset.map((a) => a.id)].some((id) => {
    const nowKey = nowById.get(id);
    if (nowKey === before.get(id)) return false;
    if (carriedSet.has(id) && nowKey === carriedSet.get(id)) return false;
    if (carriedUnset.has(id) && nowKey === undefined) return false;
    return true;
  });
}

/** Order-free copy, so two equal values always compare equal. */
function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

/**
 * Identity of an attribute's value as Google stores it. With `includeUnset`,
 * the explicit "no" choices count too: used to see whether the owner changed an
 * attribute on Google since we looked (a masked write replaces it whole). Without
 * it, only what is on, used to confirm a write (Google may not echo the "no"s).
 */
export function attributeValueKey(
  value: Pick<GbpAttributeValue, "valueType" | "bool" | "choices" | "unsetChoices" | "uris">,
  includeUnset: boolean
): string {
  return JSON.stringify([
    value.valueType,
    value.bool,
    sorted(value.choices),
    includeUnset ? sorted(value.unsetChoices) : [],
    sorted(value.uris),
  ]);
}

/** Map a stored attribute to the provider-neutral value. */
export function toGbpAttributeValue(stored: StoredAttribute): GbpAttributeValue {
  return {
    id: stored.id,
    valueType: stored.valueType,
    bool: stored.bool,
    choices: stored.choices,
    unsetChoices: stored.unsetChoices,
    uris: stored.uris,
  };
}

/** Map an approved attributes value to the provider-neutral write contract. */
export function toAttributePatch(value: AttributeValue): GbpAttributePatch {
  return {
    set: value.set.map(toGbpAttributeValue),
    unset: value.unset.map((item) => item.id),
  };
}

function choiceName(attribute: StoredAttribute, choice: string): string {
  return attribute.choiceLabels[choice] ?? choice;
}

function describeAttribute(attribute: StoredAttribute): string {
  switch (attribute.valueType) {
    case "BOOL":
      return `${attribute.label}: ${attribute.bool ? "Yes" : "No"}`;
    case "ENUM":
      return `${attribute.label}: ${attribute.choices.map((c) => choiceName(attribute, c)).join(", ")}`;
    case "REPEATED_ENUM": {
      const on = attribute.choices.map((c) => choiceName(attribute, c));
      const off = attribute.unsetChoices.map((c) => choiceName(attribute, c));
      const parts = [on.length > 0 ? on.join(", ") : "none"];
      if (off.length > 0) parts.push(`not: ${off.join(", ")}`);
      return `${attribute.label}: ${parts.join(" (")}${off.length > 0 ? ")" : ""}`;
    }
    case "URL":
      return `${attribute.label}: ${attribute.uris.join(", ")}`;
  }
}

/** Owner-facing text for a stored attributes value (what we will send). Null when it is not one. */
export function displayAttributeValue(raw: string): string | null {
  const value = parseAttributeValue(raw);
  if (!value) return null;
  return [
    ...value.set.map(describeAttribute),
    ...value.unset.map((item) => `Remove: ${item.label}`),
  ].join("\n");
}

/** Owner-facing text for the "on Google now" side. Null when it is not a stored current. */
export function displayAttributesCurrent(raw: string): string | null {
  const current = parseAttributesCurrent(raw);
  if (!current) return null;
  return current.length > 0 ? current.map(describeAttribute).join("\n") : "Not set on Google yet";
}

/**
 * Does Google already show the approved change? Each attribute to set must
 * match what is on Google (the "no" choices need not be echoed back), and each
 * attribute to remove must be gone. Only the touched attributes are compared.
 */
export function attributeChangeIsOnGoogle(
  approved: AttributeValue,
  onGoogle: readonly GbpAttributeValue[]
): boolean {
  const byId = new Map(onGoogle.map((v) => [v.id, v]));
  const setOk = approved.set.every((wanted) => {
    const have = byId.get(wanted.id);
    return !!have && attributeValueKey(have, false) === attributeValueKey(wanted, false);
  });
  const unsetOk = approved.unset.every((removed) => !byId.has(removed.id));
  return setOk && unsetOk;
}
