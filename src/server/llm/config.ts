import "server-only";

/** Default OpenRouter chat API root (OpenAI-compatible). */
export const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/**
 * Cheap default GLM for local/agent testing on OpenRouter. Override with
 * `OPENROUTER_MODEL` when you want a different router id.
 */
export const DEFAULT_OPENROUTER_MODEL = "z-ai/glm-4.7-flash";

/**
 * The longest answer asked for. Without a limit OpenRouter prices the model's whole output window before it
 * starts, and an account with little or no credit is refused with HTTP 402. Drafts are a few hundred tokens.
 */
export const MAX_ANSWER_TOKENS = 4_000;

/** Used once when the account cannot pay for the configured model (HTTP 402). Set `OPENROUTER_FALLBACK_MODEL`. */
export const DEFAULT_FALLBACK_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export type OpenRouterConfig = {
  /** A free model to try when the configured one is refused for lack of credit. */
  fallbackModel?: string;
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
 * Read OpenRouter settings from env. Returns null (fail closed) when the API
 * key is missing — agents must degrade honestly, never invent a silent fake.
 */
export function readOpenRouterConfig(
  env: Record<string, string | undefined> = process.env
): OpenRouterConfig | null {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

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

  const requireParameters = env.OPENROUTER_REQUIRE_PARAMETERS?.trim().toLowerCase() === "on";

  return {
    apiKey,
    baseUrl,
    model,
    fallbackModel: env.OPENROUTER_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL,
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
