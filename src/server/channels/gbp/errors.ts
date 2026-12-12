/** Base class so callers can catch every GBP adapter failure in one place. */
export class GbpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** No provider is selected or configured in this deployment, so GBP fails closed. */
export class GbpNotConfiguredError extends GbpError {}

/** The active provider cannot do this, such as sandbox posts or media. */
export class GbpUnsupportedError extends GbpError {}

/** Credentials were rejected or expired; the owner must reconnect. */
export class GbpAuthError extends GbpError {}

/**
 * The owner has not connected this provider yet, or their grant was revoked or
 * expired. The UI answers it with a "Connect" button, never a dead end.
 */
export class GbpNotConnectedError extends GbpError {}

/**
 * The OAuth server refused a code or refresh exchange. `code` is the RFC 6749
 * `error` value (for example `invalid_grant`) when the server sent one. Never
 * carries a token or secret in its message.
 */
export class GbpOAuthError extends GbpAuthError {
  constructor(
    message: string,
    readonly code: string | null
  ) {
    super(message);
  }
}

/** The remote API returned an error or an unreadable response. */
export class GbpApiError extends GbpError {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
  }
}
