import { normalizeEvidenceText } from "@/server/actions/attribute-suggest";
import type { ServiceValue } from "@/server/actions/payload";
import { GBP_MAX_NEW_SERVICES_PER_WRITE } from "@/server/channels/gbp/types";

/**
 * Preparing the services proposal for a business that lists few or none. Pure: no database, no Google, no AI call.
 *
 * Why it is built this way: only the owner knows which services the business really offers, and a service claimed
 * but not provided (a pharmacy "Vaccinations") is a false claim on a public page. So:
 * - the names come ONLY from the list Google offers for the business's category, never invented by the AI;
 * - the AI may point at services the owner's own profile text states, and must quote the words (checked here);
 * - only services backed by such a quote are pre-ticked; every other service is offered UNTICKED for the owner to tick;
 * - the owner approves before anything is sent (ADR 0026, ADR 0027).
 */

/** What the AI answers for one service: its name exactly as listed, and a quote from the owner's own text. */
export type ServiceAnswer = { name: string; evidence: string };

/** A quote shorter than this (after normalising) proves nothing. */
const MIN_EVIDENCE_LENGTH = 5;
const MAX_EVIDENCE_LENGTH = 200;
/** Most services the AI may point at in one answer. */
export const MAX_SUPPORTED_SERVICES = 10;

function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Keep only answers that are real: the name is one of the services Google offers that the profile does not show yet
 * (matched ignoring case and punctuation, and returned in Google's own spelling), and the quote really appears in the
 * owner's own text. A name or quote that fails is dropped, never repaired. Pure.
 */
export function vetServiceAnswers(
  answers: readonly ServiceAnswer[],
  missing: readonly string[],
  ownerText: string
): ServiceAnswer[] {
  const byKey = new Map(missing.map((name) => [nameKey(name), name] as const));
  const haystack = normalizeEvidenceText(ownerText);
  const seen = new Set<string>();
  const kept: ServiceAnswer[] = [];

  for (const answer of answers) {
    if (kept.length >= MAX_SUPPORTED_SERVICES) break;
    const key = nameKey(answer.name);
    const canonical = byKey.get(key);
    if (!canonical || seen.has(key)) continue;

    const quote = answer.evidence.trim().slice(0, MAX_EVIDENCE_LENGTH);
    const needle = normalizeEvidenceText(quote);
    if (needle.trim().length < MIN_EVIDENCE_LENGTH || !haystack.includes(needle)) continue;

    seen.add(key);
    kept.push({ name: canonical, evidence: quote });
  }
  return kept;
}

/**
 * The services to offer the owner: the ones their own words back first (with the quote, to be pre-ticked), then every
 * other service Google lists for the category, with no quote (offered unticked). Capped at what one write may carry.
 * Pure.
 */
export function buildServiceProposal(
  missing: readonly string[],
  supported: readonly ServiceAnswer[]
): ServiceValue["add"] {
  const supportedKeys = new Set(supported.map((answer) => nameKey(answer.name)));
  const first: ServiceValue["add"] = supported.map((answer) => ({
    name: answer.name,
    source: "google_list" as const,
    evidence: answer.evidence,
  }));
  const rest: ServiceValue["add"] = missing
    .filter((name) => !supportedKeys.has(nameKey(name)))
    .map((name) => ({ name, source: "google_list" as const }));
  return [...first, ...rest].slice(0, GBP_MAX_NEW_SERVICES_PER_WRITE);
}

/**
 * The ticks the owner had when they asked for descriptions, carried back in the address as `?ticked=0.3.5`, so the
 * page can show the same ticks again. Anything unreadable, or an index outside the list, is ignored; null means no
 * ticks were carried and the page uses its own start ticks. Pure.
 */
export function parseTickedParam(raw: string | string[] | undefined, count: number): ReadonlySet<number> | null {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (typeof text !== "string" || text.length === 0 || text.length > 200) return null;
  const indexes = text
    .split(".")
    .map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN))
    .filter((index) => Number.isInteger(index) && index < count);
  return indexes.length > 0 ? new Set(indexes) : null;
}

/**
 * Should a service be ticked to start? Only when the owner's own words back it. A service the owner listed
 * themselves (no `source`) is ticked, as before. Pure.
 */
export function startsTicked(service: { source?: "google_list"; evidence?: string }): boolean {
  return service.source === "google_list" ? Boolean(service.evidence) : true;
}
