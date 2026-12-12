import "server-only";

/** Cookie that carries the encrypted PKCE/state payload across the consent redirect. */
export const GBP_OAUTH_COOKIE = "gbp_oauth_pending";

/** Scoped to the callback route so no other request ever carries it. */
export const GBP_OAUTH_COOKIE_PATH = "/api/gbp/oauth";

/**
 * Cookie options for the pending-flow cookie. `lax` is required: the consent
 * screen returns via a cross-site top-level GET, which `strict` would drop.
 * The payload is encrypted and expires in 10 minutes, matching its own TTL.
 */
export function gbpOAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: GBP_OAUTH_COOKIE_PATH,
    maxAge: 10 * 60,
  };
}
