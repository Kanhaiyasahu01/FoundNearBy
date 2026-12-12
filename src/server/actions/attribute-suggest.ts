import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

/** Most suggestions one request can show, so the owner can read them all. */
export const MAX_ATTRIBUTE_SUGGESTIONS = 10;
/** Most candidate attributes described to the AI (keeps the request small). */
export const MAX_SUGGESTION_CANDIDATES = 120;
/** A quote must be at least this long once normalised, so "a" or "no" cannot count as evidence. */
const MIN_EVIDENCE_LENGTH = 4;
const MAX_EVIDENCE_LENGTH = 160;

/** What the AI (or a link) proposes for one attribute: never trusted, checked by `vetSuggestions`. */
export type RawAttributeSuggestion = {
  id: string;
  /** BOOL: `["yes"]`; ENUM: one listed value; REPEATED_ENUM: listed values. */
  choices: readonly string[];
  /** A short quote from the owner's own profile text that supports it. */
  evidence: string;
};

/** A suggestion that passed every check, with the labels the card shows. */
export type AttributeSuggestion = {
  id: string;
  label: string;
  valueType: "BOOL" | "ENUM" | "REPEATED_ENUM";
  choices: string[];
  choiceLabels: string[];
  evidence: string;
};

const OWNER_ONLY = /identif|owned|ownership|women.?led|lgbt|transgender|safe.?space|veteran|minority/i;

/**
 * Attributes that describe the OWNER or who the business welcomes ("Women-owned",
 * "Identifies as ...", LGBTQ+ friendly). These are the owner's own statement to make,
 * so the AI never sees them and a suggestion for one is always dropped. When the
 * group, name or id is ambiguous, it is excluded. Pure.
 */
export function isOwnerOnlyAttribute(meta: GbpAttributeMeta): boolean {
  return OWNER_ONLY.test(meta.id) || OWNER_ONLY.test(meta.displayName) || OWNER_ONLY.test(meta.groupDisplayName ?? "");
}

/** An option that says "no" (No Wi-Fi, Not available): never suggested, missing text is not evidence of a no. */
function isNegativeOption(option: { value: string; displayName: string }): boolean {
  return /^(no|not|none)(_|$)/i.test(option.value) || /^(no|not|none)\b/i.test(option.displayName.trim());
}

/** Lowercase letters and digits only, single-spaced, padded so a quote must match whole words. */
export function normalizeEvidenceText(text: string): string {
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

/** The owner's own words an attribute may be justified by: description and service names. */
export function profileEvidenceText(profile: {
  description: string | null;
  services: readonly { name: string }[];
}): string {
  return [profile.description ?? "", ...profile.services.map((s) => s.name)].join("\n").trim();
}

/**
 * The attributes worth asking the AI about: allowed for the category, not
 * deprecated, not owner-only, a kind it may answer (yes/no, one choice, many
 * choices; never a link), and not already set on Google or in a waiting change.
 */
export function suggestionCandidates(
  metas: readonly GbpAttributeMeta[],
  effective: ReadonlyMap<string, GbpAttributeValue>
): GbpAttributeMeta[] {
  return metas
    .filter(
      (meta) =>
        !meta.deprecated &&
        !isOwnerOnlyAttribute(meta) &&
        meta.valueType !== "URL" &&
        !effective.has(meta.id)
    )
    .slice(0, MAX_SUGGESTION_CANDIDATES);
}

/**
 * Keep only the suggestions that are safe to show. Run on the AI's answer AND again
 * when the card renders (a link can carry anything). A suggestion is dropped unless:
 * the attribute is a current candidate (allowed, not deprecated, not owner-only, not
 * already set); the answer is positive and fits its kind and listed options (Yes, one
 * listed choice, listed choices; never "no" and never a link); and its quote really
 * appears, word for word, in the owner's own text. Each attribute appears once, and at
 * most `MAX_ATTRIBUTE_SUGGESTIONS` are kept. Pure.
 */
export function vetSuggestions(
  raw: readonly RawAttributeSuggestion[],
  input: {
    metas: readonly GbpAttributeMeta[];
    effective: ReadonlyMap<string, GbpAttributeValue>;
    profileText: string;
  }
): AttributeSuggestion[] {
  const candidates = new Map(suggestionCandidates(input.metas, input.effective).map((m) => [m.id, m]));
  const haystack = normalizeEvidenceText(input.profileText);
  const seen = new Set<string>();
  const out: AttributeSuggestion[] = [];

  for (const item of raw) {
    if (out.length >= MAX_ATTRIBUTE_SUGGESTIONS) break;
    const meta = candidates.get(item.id);
    if (!meta || seen.has(item.id)) continue;

    const quote = item.evidence.trim().slice(0, MAX_EVIDENCE_LENGTH);
    const needle = normalizeEvidenceText(quote);
    if (needle.trim().length < MIN_EVIDENCE_LENGTH || !haystack.includes(needle)) continue;

    const picked = [...new Set(item.choices)];
    const options = new Map(meta.options.map((o) => [o.value, o]));
    let choices: string[];
    let choiceLabels: string[];
    if (meta.valueType === "BOOL") {
      if (picked.length !== 1 || picked[0] !== "yes") continue;
      choices = ["yes"];
      choiceLabels = ["Yes"];
    } else {
      const chosen = picked.map((value) => options.get(value));
      const ok =
        picked.length > 0 &&
        chosen.every((o): o is { value: string; displayName: string } => !!o && !isNegativeOption(o)) &&
        (meta.valueType === "REPEATED_ENUM" || picked.length === 1);
      if (!ok) continue;
      // In the metadata's own order, so equal answers always read the same.
      const inOrder = meta.options.filter((o) => picked.includes(o.value));
      choices = inOrder.map((o) => o.value);
      choiceLabels = inOrder.map((o) => o.displayName);
    }
    if (meta.valueType !== "BOOL" && meta.valueType !== "ENUM" && meta.valueType !== "REPEATED_ENUM") continue;

    seen.add(item.id);
    out.push({
      id: meta.id,
      label: meta.displayName,
      valueType: meta.valueType,
      choices,
      choiceLabels,
      // The words as matched (lowercase, no punctuation): whatever a link added around them is gone.
      evidence: needle.trim(),
    });
  }
  return out;
}

/**
 * Read the suggestions a link carries (`?ai=...`). Anything that is not the expected
 * shape yields nothing; the result is then vetted like the AI's own answer, so a
 * crafted link can never pre-fill an attribute or show a quote the owner did not write.
 */
export function parseSuggestionParam(raw: string | undefined): RawAttributeSuggestion[] {
  if (!raw || raw.length > MAX_PARAM_LENGTH) return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(json)) return [];
  return json.slice(0, MAX_ATTRIBUTE_SUGGESTIONS).flatMap((item): RawAttributeSuggestion[] => {
    if (typeof item !== "object" || item === null) return [];
    const { id, choices, evidence } = item as Record<string, unknown>;
    if (typeof id !== "string" || typeof evidence !== "string") return [];
    if (!Array.isArray(choices) || !choices.every((c) => typeof c === "string")) return [];
    return [{ id, choices: choices.slice(0, 40) as string[], evidence }];
  });
}

/** Longest link value the card reads; `parseSuggestionParam` refuses anything longer. */
const MAX_PARAM_LENGTH = 4000;

/**
 * The compact form a link carries: ids, choices and quotes only. Suggestions are
 * dropped from the end until it fits well under what the card will read, so a long one
 * can never make the whole set silently disappear.
 */
export function serializeSuggestionParam(suggestions: readonly AttributeSuggestion[]): string {
  const items = suggestions.map((s) => ({ id: s.id, choices: s.choices, evidence: s.evidence }));
  while (items.length > 0 && JSON.stringify(items).length > MAX_PARAM_LENGTH - 500) items.pop();
  return JSON.stringify(items);
}
