/**
 * Server-safe logging helpers. Expected channel / third-party soft failures
 * must not use `console.error` — Next.js surfaces those as a red "Console
 * Error" overlay in development even when the UI already failed soft. Log
 * only `error.name` (or a short label); never payloads, tokens, or PII.
 */

/** Stable class/name for logs and dead-letter rows. */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/**
 * Expected, handled failure (GBP down, LLM missing, soft dashboard leaf).
 * Uses `console.warn` so DevTools/Next do not treat it as an uncaught crash.
 */
export function logExpectedFailure(
  event: string,
  error: unknown,
  extra?: Record<string, string | number | boolean | null | undefined>
): void {
  console.warn(event, { error: errorName(error), ...extra });
}

/**
 * Unexpected failure that escaped a handler or error boundary. Keep payloads
 * out of the log; reporting services can plug in here later.
 */
export function logUnexpectedFailure(
  event: string,
  error: unknown,
  extra?: Record<string, string | number | boolean | null | undefined>
): void {
  console.error(event, { error: errorName(error), ...extra });
}
