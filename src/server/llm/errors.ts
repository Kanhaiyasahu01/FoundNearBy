/**
 * Failures from the LLM Gateway. Callers catch these and never treat a draft
 * as channel truth. Names are safe to log; messages stay short.
 */

/** Base class for every gateway failure. */
export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}

/** `OPENROUTER_API_KEY` (or related env) is missing or invalid. */
export class LlmNotConfiguredError extends LlmError {
  constructor(message = "LLM is not configured") {
    super(message);
    this.name = "LlmNotConfiguredError";
  }
}

/** Provider HTTP/network failure after the call fails. */
export class LlmProviderError extends LlmError {
  constructor(message: string) {
    super(message);
    this.name = "LlmProviderError";
  }
}

/** The model returned JSON that failed our Zod schema. */
export class LlmSchemaError extends LlmError {
  constructor(message = "Model output failed schema validation") {
    super(message);
    this.name = "LlmSchemaError";
  }
}

/**
 * This business has used its AI calls for the last 24 hours (`OPENROUTER_DAILY_CALL_LIMIT`). Thrown BEFORE any
 * request is made or any row is written, so a refused call costs nothing. Callers degrade like any other
 * failed draft: a review keeps its stub (never sent without a tap), the weekly run leaves the week open.
 */
export class LlmLimitError extends LlmError {
  constructor(message = "The daily AI call limit for this business is used up") {
    super(message);
    this.name = "LlmLimitError";
  }
}

/** The call hit `OPENROUTER_TIMEOUT_MS`. */
export class LlmTimeoutError extends LlmError {
  constructor(message = "LLM request timed out") {
    super(message);
    this.name = "LlmTimeoutError";
  }
}
