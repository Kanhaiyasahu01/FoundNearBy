/**
 * Errors every local-intel provider can raise, in the module's own words. Callers (jobs, the ledger, the screens) decide
 * what to do from the class alone, never from a vendor's error code. None of them ever carries a credential or a
 * response body (rule 12 and 34).
 */

/** Base class so callers can catch every provider failure in one place. */
export class LocalIntelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** No provider is selected or fully configured, so the feature is "not set up". Never falls back to anything else. */
export class LocalIntelNotConfiguredError extends LocalIntelError {}

/** The active backend cannot do this. A fake success is never returned instead (rule 10). */
export class LocalIntelUnsupportedError extends LocalIntelError {}

/**
 * The account itself is the problem: credentials rejected, no funds, paused, a cost limit, an address not allowed.
 * Retrying cannot fix it, so callers stop the whole run and raise an alert instead of asking again (rule 29).
 */
export class LocalIntelAccountError extends LocalIntelError {
  constructor(
    message: string,
    readonly reason: "credentials" | "account",
  ) {
    super(message);
  }
}

/**
 * The provider refused or could not take the request, and **nothing was accepted or bought**: a rate limit or a brief
 * outage on a read. Safe to try again later with backoff.
 */
export class LocalIntelRetryableError extends LocalIntelError {}

/**
 * A submit failed in a way that leaves it unknown whether the provider created the tasks (a timeout, a server fault, an
 * answer that cannot be matched to the request). **Never resubmit blindly:** the job layer must reconcile against its
 * stored task references first, or it may buy the same points twice (rule 27).
 */
export class LocalIntelAmbiguousSubmitError extends LocalIntelError {}

/** The provider answered, but not in the shape the adapter expects. Raised by the schema check, never with the payload. */
export class LocalIntelResponseError extends LocalIntelError {}

/** The provider returned an error status that is neither an account problem nor worth retrying. */
export class LocalIntelApiError extends LocalIntelError {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}
