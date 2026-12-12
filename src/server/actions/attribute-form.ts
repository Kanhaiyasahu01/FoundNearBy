import type { AttributeChange } from "@/server/actions/attribute-change";
import {
  attributeValueProblem,
  MAX_ANSWERS,
  storedFromGoogle,
} from "@/server/actions/attribute-change";
import type { AttributeValue } from "@/server/actions/attribute-payload";
import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

/** Form field names the attributes card posts. One place so the card and the action agree. */
export const ATTRIBUTE_TYPE_FIELD = "t:";
/** Prefix of the field holding the owner's answer for one attribute (followed by its id). */
export const ATTRIBUTE_ANSWER_FIELD = "a:";

const KINDS = new Set(["BOOL", "ENUM", "REPEATED_ENUM", "URL"]);

/** The slice of `FormData` this reads, so tests need no DOM. */
export type AnswerSource = {
  keys(): IterableIterator<string>;
  get(name: string): FormDataEntryValue | null;
  getAll(name: string): FormDataEntryValue[];
};

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Turn the card's posted answers into changes, one per attribute the card showed.
 * Nothing here is trusted: the kind comes from the post but is checked against
 * Google's own metadata by `buildAttributeProposal`, which also drops every answer
 * that equals what is already there. An empty answer means "not set", which
 * becomes a removal (a no-op when it was never set).
 */
export function parseAttributeAnswers(
  source: AnswerSource
): { ok: true; changes: AttributeChange[] } | { ok: false; error: string } {
  const ids: string[] = [];
  for (const key of source.keys()) {
    if (key.startsWith(ATTRIBUTE_TYPE_FIELD) && !ids.includes(key.slice(ATTRIBUTE_TYPE_FIELD.length))) {
      ids.push(key.slice(ATTRIBUTE_TYPE_FIELD.length));
    }
    if (ids.length > MAX_ANSWERS) return { ok: false, error: "That is too many changes at once." };
  }

  const changes: AttributeChange[] = [];
  for (const id of ids) {
    const kind = text(source.get(`${ATTRIBUTE_TYPE_FIELD}${id}`));
    if (!KINDS.has(kind)) return { ok: false, error: "That option is not valid." };
    const field = `${ATTRIBUTE_ANSWER_FIELD}${id}`;
    switch (kind) {
      case "BOOL": {
        const answer = text(source.get(field));
        if (answer === "yes") changes.push({ kind: "bool", id, value: true });
        else if (answer === "no") changes.push({ kind: "bool", id, value: false });
        else if (answer === "") changes.push({ kind: "remove", id });
        else return { ok: false, error: "That answer is not valid." };
        break;
      }
      case "ENUM": {
        const answer = text(source.get(field));
        changes.push(answer === "" ? { kind: "remove", id } : { kind: "enum", id, choice: answer });
        break;
      }
      case "REPEATED_ENUM": {
        const choices = [...new Set(source.getAll(field).map(text).filter(Boolean))];
        changes.push({ kind: "multi", id, choices });
        break;
      }
      case "URL": {
        const answer = text(source.get(field));
        changes.push(answer === "" ? { kind: "remove", id } : { kind: "url", id, uri: answer });
        break;
      }
    }
  }
  if (changes.length === 0) return { ok: false, error: "Choose something to change." };
  return { ok: true, changes };
}

/**
 * Can the card's control show this current value exactly, so posting it back
 * changes nothing? False for a value the control would lose: a choice Google no
 * longer lists, a non-https or several links, an unset yes/no. Such an attribute
 * is shown read-only and never posted, so it can never be altered by accident.
 */
export function attributeFitsControl(
  have: GbpAttributeValue | undefined,
  meta: GbpAttributeMeta
): boolean {
  if (!have) return true;
  if (attributeValueProblem(storedFromGoogle(have, meta), meta) !== null) return false;
  return have.valueType !== "URL" || have.uris.length === 1;
}

/**
 * What the listing will show once the change still on its way goes out: the
 * card starts from this, so the owner edits the newest picture and can undo a
 * waiting change by putting a value back.
 */
export function effectiveAttributes(
  current: readonly GbpAttributeValue[],
  pending: AttributeValue | null
): Map<string, GbpAttributeValue> {
  const out = new Map<string, GbpAttributeValue>(current.map((value) => [value.id, value]));
  for (const item of pending?.set ?? []) out.set(item.id, item);
  for (const item of pending?.unset ?? []) out.delete(item.id);
  return out;
}
