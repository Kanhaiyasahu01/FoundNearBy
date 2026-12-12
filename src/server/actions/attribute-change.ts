import {
  type AttributeValue,
  type StoredAttribute,
  attributeValueKey,
} from "@/server/actions/attribute-payload";
import {
  GBP_ATTRIBUTE_ID_PATTERN,
  GBP_MAX_ATTRIBUTE_CHANGES,
  type GbpAttributeMeta,
  type GbpAttributeValue,
} from "@/server/channels/gbp/types";

/** What the owner asked for on ONE attribute. Never trusted: every part is checked here. */
export type AttributeChange =
  | { kind: "bool"; id: string; value: boolean }
  | { kind: "enum"; id: string; choice: string }
  | { kind: "multi"; id: string; choices: readonly string[] }
  | { kind: "url"; id: string; uri: string }
  | { kind: "remove"; id: string };

export type AttributeProposal =
  | {
      ok: true;
      /** The whole partial change to approve and send (includes any change still waiting). */
      value: AttributeValue;
      /** What Google shows now for every attribute in `value` that is set there. */
      current: StoredAttribute[];
      /** The waiting change this was built on top of (null when none), so apply can tell it landing from an outside edit. */
      carried: AttributeValue | null;
    }
  | { ok: false; error: string };

const MAX_URI_LENGTH = 2000;
/** Most answers one form post may carry (a listing has far fewer attributes than this). */
export const MAX_ANSWERS = 500;

/** Plain-words reason Google would refuse this value for its attribute, or null. */
export function attributeValueProblem(
  value: Pick<StoredAttribute, "valueType" | "bool" | "choices" | "unsetChoices" | "uris">,
  meta: GbpAttributeMeta
): string | null {
  if (value.valueType !== meta.valueType) return `${meta.displayName} takes a different kind of answer.`;
  const options = new Set(meta.options.map((o) => o.value));
  switch (value.valueType) {
    case "BOOL":
      return value.bool === null ? `${meta.displayName} needs Yes or No.` : null;
    case "ENUM":
      return value.choices.length === 1 && options.has(value.choices[0])
        ? null
        : `${meta.displayName} needs one of its listed choices.`;
    case "REPEATED_ENUM": {
      const all = [...value.choices, ...value.unsetChoices];
      if (!all.every((choice) => options.has(choice))) {
        return `${meta.displayName} has a choice Google does not list.`;
      }
      return value.choices.some((choice) => value.unsetChoices.includes(choice))
        ? `${meta.displayName} has a choice both on and off.`
        : null;
    }
    case "URL":
      return value.uris.length > 0 && value.uris.every(isHttpsUrl)
        ? null
        : `${meta.displayName} needs a link that starts with https://.`;
  }
}

function isHttpsUrl(raw: string): boolean {
  if (raw.length > MAX_URI_LENGTH) return false;
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}

/** Display names for the options of a stored value. */
function choiceLabels(meta: GbpAttributeMeta, choices: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const choice of choices) {
    out[choice] = meta.options.find((o) => o.value === choice)?.displayName ?? choice;
  }
  return out;
}

/** In the metadata's own option order, so equal sets always serialise the same. */
function inOptionOrder(meta: GbpAttributeMeta, choices: readonly string[]): string[] {
  const wanted = new Set(choices);
  return meta.options.map((o) => o.value).filter((value) => wanted.has(value));
}

function toStored(
  meta: GbpAttributeMeta,
  fields: Pick<StoredAttribute, "bool" | "choices" | "unsetChoices" | "uris">
): StoredAttribute {
  return {
    id: meta.id,
    label: meta.displayName,
    valueType: meta.valueType,
    ...fields,
    choiceLabels: choiceLabels(meta, [...fields.choices, ...fields.unsetChoices]),
  };
}

/** The stored copy of a value read from Google, with labels from the metadata when known. */
export function storedFromGoogle(value: GbpAttributeValue, meta?: GbpAttributeMeta): StoredAttribute {
  return {
    id: value.id,
    label: meta?.displayName ?? value.id.replace(/^attributes\//, ""),
    valueType: value.valueType,
    bool: value.bool,
    choices: [...value.choices],
    unsetChoices: [...value.unsetChoices],
    uris: [...value.uris],
    choiceLabels: meta
      ? choiceLabels(meta, [...value.choices, ...value.unsetChoices])
      : Object.fromEntries([...value.choices, ...value.unsetChoices].map((c) => [c, c])),
  };
}

/**
 * Build the owner's change as ONE partial value to approve. `current` is what
 * Google shows now (fresh), `metas` is what the listing's category allows, and
 * `pending` is any change the owner already has waiting: each new proposal is
 * built on top of it, so the latest action always carries every change and the
 * "newest approval wins" rule can never drop one.
 *
 * Rules (ADR 0030): only attributes the category allows and that are not
 * deprecated; the answer must fit the attribute's kind and listed choices; a link
 * must be https; a change that equals what Google (or the waiting change) already
 * says is dropped; clearing a choice in a multi-choice attribute becomes an
 * explicit "no" for it, and choices the owner never touched stay as they were.
 * Pure: no database, no Google.
 */
export function buildAttributeProposal(input: {
  metas: readonly GbpAttributeMeta[];
  current: readonly GbpAttributeValue[];
  pending: AttributeValue | null;
  changes: readonly AttributeChange[];
}): AttributeProposal {
  const { metas, current, pending, changes } = input;
  if (changes.length === 0) return { ok: false, error: "Choose something to change." };
  // The card posts every attribute it shows, most of them unchanged (dropped below),
  // so this only bounds the request; the real cap applies to the net change.
  if (changes.length > MAX_ANSWERS) {
    return { ok: false, error: "That is too many changes at once." };
  }

  const metaById = new Map(metas.map((meta) => [meta.id, meta]));
  const onGoogle = new Map(current.map((value) => [value.id, value]));

  // What the listing will look like once the change that is already waiting goes out.
  const effective = new Map<string, GbpAttributeValue>(onGoogle);
  const set = new Map<string, StoredAttribute>();
  const unset = new Map<string, string>();
  for (const item of pending?.set ?? []) {
    set.set(item.id, item);
    effective.set(item.id, item);
  }
  for (const item of pending?.unset ?? []) {
    unset.set(item.id, item.label);
    effective.delete(item.id);
  }

  const seen = new Set<string>();
  for (const change of changes) {
    if (!GBP_ATTRIBUTE_ID_PATTERN.test(change.id)) {
      return { ok: false, error: "That option is not valid." };
    }
    if (seen.has(change.id)) return { ok: false, error: "An option appears twice." };
    seen.add(change.id);
    const meta = metaById.get(change.id);
    if (!meta || meta.deprecated) {
      return { ok: false, error: "That option is not available for your business category." };
    }
    const have = effective.get(change.id);

    if (change.kind === "remove") {
      if (!have) continue; // already not set: nothing to do
      set.delete(change.id);
      unset.set(change.id, meta.displayName);
      effective.delete(change.id);
      continue;
    }

    let next: StoredAttribute;
    switch (change.kind) {
      case "bool":
        next = toStored(meta, { bool: change.value, choices: [], unsetChoices: [], uris: [] });
        break;
      case "enum":
        next = toStored(meta, { bool: null, choices: [change.choice], unsetChoices: [], uris: [] });
        break;
      case "multi": {
        const picked = inOptionOrder(meta, change.choices);
        // A choice that was on and is now off is an explicit "no"; earlier "no"s stay.
        const wasOn = have?.choices ?? [];
        const off = inOptionOrder(meta, [
          ...(have?.unsetChoices ?? []),
          ...wasOn.filter((choice) => !picked.includes(choice)),
        ]).filter((choice) => !picked.includes(choice));
        next = toStored(meta, { bool: null, choices: picked, unsetChoices: off, uris: [] });
        break;
      }
      case "url":
        next = toStored(meta, { bool: null, choices: [], unsetChoices: [], uris: [change.uri.trim()] });
        break;
    }
    // An answer equal to what is already there is skipped BEFORE it is validated: the card posts
    // every attribute, and a value Google already holds (even an old one that would not pass
    // today's rules) must not block the owner's real change.
    if (have && attributeValueKey(have, true) === attributeValueKey(next, true)) continue; // no-op
    // Nothing ticked on an attribute that is not set: the form's "left alone", not a change.
    if (!have && change.kind === "multi" && next.choices.length === 0) continue;
    const problem = attributeValueProblem(next, meta);
    if (problem) return { ok: false, error: problem };
    if (change.kind === "multi" && change.choices.length !== next.choices.length) {
      return { ok: false, error: `${meta.displayName} has a choice Google does not list.` };
    }

    unset.delete(change.id);
    set.set(change.id, next);
    effective.set(change.id, next);
  }

  // Drop anything that nets out to what Google already shows (e.g. undoing a waiting change).
  for (const [id, item] of [...set]) {
    const google = onGoogle.get(id);
    if (google && attributeValueKey(google, true) === attributeValueKey(item, true)) set.delete(id);
  }
  for (const id of [...unset.keys()]) if (!onGoogle.has(id)) unset.delete(id);

  if (set.size + unset.size === 0) {
    return { ok: false, error: "That is already how it is on Google, so there is nothing to send." };
  }

  if (set.size + unset.size > GBP_MAX_ATTRIBUTE_CHANGES) {
    return { ok: false, error: "That is too many changes at once. Save fewer at a time." };
  }

  const touched = [...set.keys(), ...unset.keys()];
  return {
    ok: true,
    value: {
      set: [...set.values()],
      unset: [...unset].map(([id, label]) => ({ id, label })),
    },
    current: touched.flatMap((id) => {
      const google = onGoogle.get(id);
      return google ? [storedFromGoogle(google, metaById.get(id))] : [];
    }),
    carried: pending,
  };
}

/** Why an approved change must not go out as it is, or null: re-checked against the category's attributes. */
export function approvedAttributesProblem(
  value: AttributeValue,
  metas: readonly GbpAttributeMeta[]
): string | null {
  const metaById = new Map(metas.map((meta) => [meta.id, meta]));
  for (const id of [...value.set.map((a) => a.id), ...value.unset.map((a) => a.id)]) {
    const meta = metaById.get(id);
    if (!meta || meta.deprecated) {
      return "An attribute is no longer available for your business category. Start again from your profile.";
    }
  }
  for (const attribute of value.set) {
    const problem = attributeValueProblem(attribute, metaById.get(attribute.id)!);
    if (problem) return problem;
  }
  return null;
}
