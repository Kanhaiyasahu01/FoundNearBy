import "server-only";

/** Default OpenRouter chat API root (OpenAI-compatible). */
export const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/**
 * A free Google model (there is no free Gemini on OpenRouter; Gemma is Google's free family). Override with
 * `OPENROUTER_MODEL`, for example a paid Gemini once the account has credit.
 */
export const DEFAULT_OPENROUTER_MODEL = "google/gemma-4-31b-it:free";

/**
 * The longest answer asked for. Without a limit OpenRouter prices the model's whole output window before it
 * starts, and an account with little or no credit is refused with HTTP 402. Drafts are a few hundred tokens.
 */
export const MAX_ANSWER_TOKENS = 4_000;

/**
 * Tried in order when a model refuses (rate limited, no credit, down). Free models are often rate limited, so
 * one is not enough. Set `OPENROUTER_FALLBACK_MODEL` to a comma separated list to change it.
 */
export const DEFAULT_FALLBACK_MODELS: readonly string[] = [
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-lightning:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  // OpenRouter's own router, last: it picks whatever free model is up, so this list going stale does not stop drafts.
  "openrouter/free",
];

/** With fallbacks, the longest wait for any one model before the next is tried. */
export const ATTEMPT_TIMEOUT_MS = 25_000;

/** Google's OpenAI-compatible endpoint for the Gemini API. */
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";

/** Gemini models with a free tier, tried in order. Set `GEMINI_MODEL` to a comma separated list to change them. */
export const DEFAULT_GEMINI_MODELS: readonly string[] = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"];

export type OpenRouterConfig = {
  /** Google's Gemini API, asked before OpenRouter when `GEMINI_API_KEY` is set. */
  gemini?: { apiKey: string; models: readonly string[] };
  /** Free models to try when the configured one refuses. */
  fallbackModels?: readonly string[];
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Bound every provider call so a hung model cannot stall a worker forever. */
  timeoutMs: number;
  /**
   * `off` sends `reasoning: { enabled: false }`: the model answers directly instead of "thinking" first.
   * Measured 2026-11-26 on `z-ai/glm-4.7-flash`: a short description took 19 to 30 s (about 600 tokens, half
   * of the calls hit the 30 s limit) with thinking, and 3 s (about 90 tokens) without it. `default` leaves the
   * model's own behaviour. Optional so a config built without it keeps the model default.
   */
  reasoning?: "off" | "default";
  /**
   * Send `provider: { require_parameters: true }`, which makes OpenRouter use only providers that support every
   * request parameter. Off by default since 2026-11-26: with it on, calls were routed to a provider that stalled and
   * EVERY call timed out at the full limit with no tokens (services, descriptions, replies, posts), while the same
   * request without it answered in about 1 s from another provider. The answer is still checked against the schema,
   * so a provider that ignores the JSON format fails safe (an unusable draft is dropped). Set
   * `OPENROUTER_REQUIRE_PARAMETERS=on` to force it back. Optional so a config built without it means off.
   */
  requireParameters?: boolean;
  /**
   * Most AI calls one business may make in 24 hours, set with `OPENROUTER_DAILY_CALL_LIMIT`. Undefined means NO limit,
   * which is the default (owner, 2026-11-26: no limit while testing, AI will be used a lot). Set it before real
   * customers use the app, so a runaway loop or someone tapping "prepare with AI" over and over stops at a number
   * instead of at the bill.
   */
  dailyCallLimit?: number;
};

/**
 * Hybrid "thinking" models that are slow and costly for short structured drafts, where thinking is switched
 * off unless the owner says otherwise. Other models are never sent the field (with `require_parameters` a
 * provider that does not support it could be skipped).
 */
const THINKING_OFF_BY_DEFAULT = /^z-ai\/glm-/;

/**
 * Read the model settings from env. Returns null (fail closed) when there is neither a Gemini nor an OpenRouter
 * key — agents must degrade honestly, never invent a silent fake.
 */
export function readOpenRouterConfig(
  env: Record<string, string | undefined> = process.env
): OpenRouterConfig | null {
  const apiKey = env.OPENROUTER_API_KEY?.trim() ?? "";
  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey && !geminiKey) return null;
  const geminiModels = env.GEMINI_MODEL?.split(",").map((id) => id.trim()).filter(Boolean);

  const baseRaw = env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL;
  let baseUrl: string;
  try {
    const url = new URL(baseRaw);
    if (url.protocol !== "https:") return null;
    baseUrl = url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }

  const model = env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
  const timeoutRaw = env.OPENROUTER_TIMEOUT_MS?.trim();
  // 60 s: with thinking off a draft takes about 3 s, but the router sometimes stalls for ~30 s (seen on 2026-11-26),
  // and a 30 s limit turned those into failed drafts. A hung call is still cut off, never waited on forever.
  const timeoutMs = timeoutRaw ? Number(timeoutRaw) : 60_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 120_000) {
    return null;
  }

  // `OPENROUTER_REASONING=off|default` decides; unset follows the model (off for the GLM flash default).
  const reasoningRaw = env.OPENROUTER_REASONING?.trim().toLowerCase();
  const reasoning: "off" | "default" =
    reasoningRaw === "off" || reasoningRaw === "default"
      ? reasoningRaw
      : THINKING_OFF_BY_DEFAULT.test(model)
        ? "off"
        : "default";

  // No limit unless the owner sets one: a whole number from 1 to 100000. Unset, 0 or anything unreadable means no limit,
  // so a typo can never block the AI while testing.
  const limitRaw = Number(env.OPENROUTER_DAILY_CALL_LIMIT?.trim());
  const dailyCallLimit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 100_000 ? limitRaw : undefined;

  const fallbacks = env.OPENROUTER_FALLBACK_MODEL?.split(",").map((id) => id.trim()).filter(Boolean);

  const requireParameters = env.OPENROUTER_REQUIRE_PARAMETERS?.trim().toLowerCase() === "on";

  return {
    ...(geminiKey ? { gemini: { apiKey: geminiKey, models: geminiModels?.length ? geminiModels : DEFAULT_GEMINI_MODELS } } : {}),
    apiKey,
    baseUrl,
    model,
    fallbackModels: fallbacks?.length ? fallbacks : DEFAULT_FALLBACK_MODELS,
    timeoutMs,
    reasoning,
    ...(requireParameters ? { requireParameters } : {}),
    ...(dailyCallLimit ? { dailyCallLimit } : {}),
  };
}

/** True when agents may call a model in this process. */
export function isLlmConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return readOpenRouterConfig(env) !== null;
}
