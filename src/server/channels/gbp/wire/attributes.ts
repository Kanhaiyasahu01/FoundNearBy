import { z } from "zod";
import { GbpApiError } from "@/server/channels/gbp/errors";
import {
  GBP_ATTRIBUTE_ID_PATTERN,
  GBP_MAX_ATTRIBUTE_CHANGES,
  type GbpAttributeMeta,
  type GbpAttributePatch,
  type GbpAttributeValue,
  type GbpAttributeValueType,
} from "@/server/channels/gbp/types";

const VALUE_TYPES = ["BOOL", "ENUM", "REPEATED_ENUM", "URL"] as const;

function asValueType(raw: string | undefined): GbpAttributeValueType | null {
  return (VALUE_TYPES as readonly string[]).includes(raw ?? "")
    ? (raw as GbpAttributeValueType)
    : null;
}

/** Attribute values as set on a listing: `GET locations/{id}/attributes`. */
const wireAttributeSchema = z.object({
  name: z.string(),
  valueType: z.string().optional(),
  values: z.array(z.union([z.boolean(), z.string()])).optional(),
  uriValues: z.array(z.object({ uri: z.string().optional() })).optional(),
  repeatedEnumValue: z
    .object({
      setValues: z.array(z.string()).optional(),
      unsetValues: z.array(z.string()).optional(),
    })
    .optional(),
});

/** The whole `GET locations/{id}/attributes` answer. */
export const attributesReadSchema = z.object({
  attributes: z.array(wireAttributeSchema).optional(),
});

/** Which attributes a category allows: `GET attributes?parent=locations/{id}`. */
export const attributeMetadataPageSchema = z.object({
  attributeMetadata: z
    .array(
      z.object({
        parent: z.string(),
        valueType: z.string(),
        displayName: z.string().optional(),
        groupDisplayName: z.string().optional(),
        repeatable: z.boolean().optional(),
        deprecated: z.boolean().optional(),
        valueMetadata: z
          .array(z.object({ value: z.string(), displayName: z.string().optional() }))
          .optional(),
      })
    )
    .optional(),
  nextPageToken: z.string().optional(),
});

/** What Google answers to an attributes update: the attributes resource, whose body we do not rely on. */
export const attributesAckSchema = z.object({ name: z.string().optional() });

/** Map the values Google sent. Entries of a kind we do not know are skipped, never guessed. */
export function toGbpAttributeValues(
  wire: z.infer<typeof attributesReadSchema>
): GbpAttributeValue[] {
  return (wire.attributes ?? []).flatMap((item): GbpAttributeValue[] => {
    const valueType = asValueType(item.valueType);
    if (!valueType) return [];
    const bool = item.values?.find((v): v is boolean => typeof v === "boolean");
    const strings = (item.values ?? []).filter((v): v is string => typeof v === "string");
    return [
      {
        id: item.name,
        valueType,
        bool: valueType === "BOOL" ? (bool ?? null) : null,
        choices:
          valueType === "REPEATED_ENUM"
            ? (item.repeatedEnumValue?.setValues ?? [])
            : valueType === "ENUM"
              ? strings
              : [],
        unsetChoices: valueType === "REPEATED_ENUM" ? (item.repeatedEnumValue?.unsetValues ?? []) : [],
        uris:
          valueType === "URL"
            ? (item.uriValues ?? []).flatMap((u) => (u.uri ? [u.uri] : []))
            : [],
      },
    ];
  });
}

/** Map one page of attribute metadata. Unknown kinds are skipped. */
export function toGbpAttributeMetas(
  wire: z.infer<typeof attributeMetadataPageSchema>
): GbpAttributeMeta[] {
  return (wire.attributeMetadata ?? []).flatMap((item): GbpAttributeMeta[] => {
    const valueType = asValueType(item.valueType);
    if (!valueType) return [];
    return [
      {
        id: item.parent,
        valueType,
        displayName: item.displayName?.trim() || item.parent.replace(/^attributes\//, ""),
        groupDisplayName: item.groupDisplayName?.trim() || null,
        repeatable: item.repeatable ?? valueType === "REPEATED_ENUM",
        deprecated: item.deprecated ?? false,
        options: (item.valueMetadata ?? []).map((option) => ({
          value: option.value,
          displayName: option.displayName?.trim() || option.value,
        })),
      },
    ];
  });
}

/** One entry in the update body for a value to set, in Google's wire shape. */
function toWireAttribute(value: GbpAttributeValue): Record<string, unknown> {
  switch (value.valueType) {
    case "BOOL":
      if (value.bool === null) throw new GbpApiError("A yes/no attribute needs a value", null);
      return { name: value.id, values: [value.bool] };
    case "ENUM":
      if (value.choices.length !== 1) {
        throw new GbpApiError("A choice attribute needs exactly one choice", null);
      }
      return { name: value.id, values: [value.choices[0]] };
    case "REPEATED_ENUM":
      return {
        name: value.id,
        repeatedEnumValue: {
          setValues: [...value.choices],
          // Only sent when there are explicit "no" choices, so the shape stays minimal otherwise.
          ...(value.unsetChoices.length > 0 ? { unsetValues: [...value.unsetChoices] } : {}),
        },
      };
    case "URL":
      if (value.uris.length === 0) throw new GbpApiError("A link attribute needs a link", null);
      return { name: value.id, uriValues: value.uris.map((uri) => ({ uri })) };
  }
}

/**
 * Build the update: ONLY the attributes named in the mask are touched (Google:
 * "attributes provided but not in the mask are ignored", and an attribute in the
 * mask with no entry is removed). Pure, so the exact wire shape is unit-tested.
 * Refuses a malformed id, an id both set and unset, a duplicate, an empty change
 * and more than `GBP_MAX_ATTRIBUTE_CHANGES`.
 */
export function buildAttributesUpdate(
  location: string,
  patch: GbpAttributePatch
): { attributeMask: string; body: Record<string, unknown> } {
  const setIds = patch.set.map((value) => value.id);
  const ids = [...setIds, ...patch.unset];
  if (ids.length === 0) throw new GbpApiError("Nothing to update", null);
  if (ids.length > GBP_MAX_ATTRIBUTE_CHANGES) {
    throw new GbpApiError("Too many attribute changes at once", null);
  }
  if (!ids.every((id) => GBP_ATTRIBUTE_ID_PATTERN.test(id))) {
    throw new GbpApiError("Invalid attribute", null);
  }
  if (new Set(ids).size !== ids.length) {
    throw new GbpApiError("An attribute appears twice in one change", null);
  }
  return {
    attributeMask: ids.join(","),
    body: {
      name: `${location}/attributes`,
      attributes: patch.set.map(toWireAttribute),
    },
  };
}
