import { checkPackRules } from "@/server/guardrails/packs";
import type { GuardrailPack } from "@/server/guardrails/types";
import { GBP_SERVICE_DESCRIPTION_MAX } from "@/server/channels/gbp/types";

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const URL_RE =
  /(?:https?:\/\/|www\.)[^\s]+|(?:[a-z0-9-]+\.)+(?:com|net|org|in|io|co|uk|ai)\b/i;
const HASHTAG_RE = /(^|\s)#[\p{L}\p{N}_]+/u;

/** The outcome of checking one service description. */
export type ServiceDescriptionCheck =
  | { ok: true; text: string }
  | { ok: false; error: string };

/**
 * Deterministic checks for the text of ONE service on a Google listing, run at
 * approval and again before sending (like reply and post guardrails). Pure.
 *
 * - Blank is fine: a description is optional, and the result text is "".
 * - At most 250 characters (Google's recommended length for a service label).
 * - No links, email addresses or hashtags: a service line is a plain fact.
 * - The category pack applies as for posts, so a healthcare business cannot
 *   publish "cures" or "no side effects" claims, and a legal one cannot
 *   promise an outcome.
 *
 * It never invents or rewrites text: it only passes or explains why not.
 */
export function checkServiceDescription(
  raw: string,
  pack: GuardrailPack
): ServiceDescriptionCheck {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return { ok: true, text: "" };

  if (text.length > GBP_SERVICE_DESCRIPTION_MAX) {
    return {
      ok: false,
      error: `Keep it under ${GBP_SERVICE_DESCRIPTION_MAX} characters.`,
    };
  }
  if (URL_RE.test(text)) {
    return { ok: false, error: "Links are not allowed in a service description." };
  }
  if (EMAIL_RE.test(text)) {
    return {
      ok: false,
      error: "Email addresses are not allowed in a service description.",
    };
  }
  if (HASHTAG_RE.test(text)) {
    return { ok: false, error: "Hashtags are not allowed in a service description." };
  }

  const blocks = checkPackRules({ text, pack, subject: "post" });
  if (blocks.length > 0) {
    return { ok: false, error: blocks.map((v) => v.message).join(" ") };
  }
  return { ok: true, text };
}
