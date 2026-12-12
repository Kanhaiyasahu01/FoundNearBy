/** Why a pure-core function refused its input. */
export type CoreErrorCode =
  /** The input is outside what the function can answer (an even grid size, a missing place id). */
  | "INVALID_INPUT"
  /** A request is above a configured limit. */
  | "LIMIT_EXCEEDED"
  /** A price needed for an estimate is not known, so no number is invented. */
  | "UNPRICED";

/** The one error type thrown by `core/`, so callers can tell a refusal from a bug. */
export class LocalIntelCoreError extends Error {
  readonly code: CoreErrorCode;

  constructor(code: CoreErrorCode, message: string) {
    super(message);
    this.name = "LocalIntelCoreError";
    this.code = code;
  }
}
