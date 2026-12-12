import type { AiAssistantId } from "../ports/domain";

/**
 * The shape of a price table. Money is integer micro-USD (1,000,000 = $1) so no float ever touches a charge (rule 24).
 * Every entry carries its source and the date it was read. Logic never holds a price literal; it reads a table.
 *
 * The numbers themselves belong to the vendor, so each vendor folder ships its own table (see
 * `providers/<vendor>/prices.ts`) and the estimator is handed the active provider's table. Swapping vendors swaps prices.
 *
 * Status meanings:
 * - `vendor_stated`: read from the vendor's public pricing on `verifiedOn`, not yet proven by a real call.
 * - `verified`: confirmed against a real response's reported cost (set after the test ladder, never before).
 * - `unpriced`: the vendor lists no price; estimates refuse to guess (see `UNPRICED_ASSUMPTION_MICRO_USD`).
 */
export type PriceEntry =
  | {
      readonly microUsd: number;
      readonly status: "vendor_stated" | "verified";
      readonly unit: string;
      readonly sourceUrl: string;
      readonly verifiedOn: string;
    }
  | {
      readonly microUsd: null;
      readonly status: "unpriced";
      readonly unit: string;
      readonly sourceUrl: string;
      readonly verifiedOn: string;
    };

/** Every priced operation the module can buy. The names are domain words, not a vendor's. */
export type PriceKey =
  | "mapsSearchStandard"
  | "mapsSearchLive"
  | "businessInfo"
  | "businessUpdatesBase"
  | "businessUpdatesPerBlock"
  | "searchVolumeLive"
  | "searchVolumeQueued"
  | "aiChatgpt"
  | "aiGemini"
  | "aiPerplexity"
  | "aiGoogleAiOverview"
  | "aiGrok"
  | "aiLlama"
  | "aiClaude";

/** A complete price table. Tests and callers can pass their own to check a what-if. */
export type PriceTable = Readonly<Record<PriceKey, PriceEntry>>;

/** Which price entry an assistant's question is billed under. */
export const AI_PRICE_KEY: Readonly<Record<AiAssistantId, PriceKey>> = {
  chatgpt: "aiChatgpt",
  gemini: "aiGemini",
  perplexity: "aiPerplexity",
  google_ai_overview: "aiGoogleAiOverview",
  grok: "aiGrok",
  llama: "aiLlama",
  claude: "aiClaude",
};

/**
 * A stand-in for assistants a vendor does not price: the dearest known price per question. Used only when a caller
 * asks for an estimate that includes assumptions, and the result then says which assistants were assumed. A real scan
 * never runs on an assumed price.
 */
export const UNPRICED_ASSUMPTION_MICRO_USD = 10_600;
