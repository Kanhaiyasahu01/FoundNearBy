import { checkServiceDescription } from "@/server/guardrails/service-description";
import type { ServiceDescriptionCheck } from "@/server/guardrails/service-description";
import type { GuardrailPack } from "@/server/guardrails/types";

/** Prices and currency: an AI must never state a price it was not given. */
const PRICE_RE =
  /(?:₹|\brs\.?\s*\d|\binr\b|\brupees?\b|\busd\b|\$\s*\d|\b\d[\d,.]*\s*(?:\/|per)\s*(?:hour|hr|day|month|visit|session|sitting|piece|kg|km)\b|\bstarting\s+(?:at|from)\s+\d|\bfree\s+of\s+charge\b)/i;

/** Percentages and discounts. */
const PERCENT_RE = /\b\d+(?:\.\d+)?\s*%|\bpercent\b/i;

/**
 * Claims an AI cannot know and the owner did not give: rankings, awards,
 * certifications, guarantees and "best" style superlatives.
 */
const UNVERIFIABLE_RE =
  /\b(?:best|no\.?\s*1|number\s*(?:one|1)|#\s*1|top[-\s]rated|award[-\s]?winning|awards?|certified|accredited|licen[sc]ed|guarantee[ds]?|guaranteed|world[-\s]class|leading|famous|trusted\s+by|years?\s+of\s+experience|since\s+\d{4}|expert|specialist)\b/i;

/**
 * The checks for text an AI WROTE as a service description. It must pass every
 * check owner-typed text does (length, no links, the category pack), and also
 * contain no price, percentage, award, certification, ranking or guarantee, since
 * the owner never gave those facts (roadmap F3: "no invented prices, claims or
 * credentials"). Owner-typed text is held only to the normal rules: it is the
 * owner's own facts. A draft that fails is left empty, never shown as if fine. Pure.
 */
export function checkDraftedDescription(
  raw: string,
  pack: GuardrailPack
): ServiceDescriptionCheck {
  const base = checkServiceDescription(raw, pack);
  if (!base.ok) return base;
  if (PRICE_RE.test(base.text)) {
    return { ok: false, error: "Drafts may not state a price." };
  }
  if (PERCENT_RE.test(base.text)) {
    return { ok: false, error: "Drafts may not state percentages or discounts." };
  }
  if (UNVERIFIABLE_RE.test(base.text)) {
    return {
      ok: false,
      error: "Drafts may not claim awards, rankings, certifications, experience or guarantees.",
    };
  }
  return base;
}
