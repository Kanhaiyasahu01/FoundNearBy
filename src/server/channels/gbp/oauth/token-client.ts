import "server-only";

import { z } from "zod";
import { GbpApiError, GbpOAuthError } from "@/server/channels/gbp/errors";
import type { GbpOAuthBackend } from "@/server/channels/gbp/oauth/backend";

const TOKEN_TIMEOUT_MS = 8_000;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});

const oauthErrorSchema = z.object({ error: z.string().optional() });

/** Tokens from one grant. The access token is used once and never stored. */
export type TokenGrant = {
  accessToken: string;
  /** Present on the code exchange; present on refresh only if the server rotates it. */
  refreshToken: string | null;
  scope: string | null;
};

/** RFC 6749 error codes are short snake_case words; anything else is dropped, not echoed. */
function safeErrorCode(value: string | undefined): string | null {
  return value && /^[a-z_]{1,40}$/.test(value) ? value : null;
}

/**
 * POST to the backend's token endpoint (form-encoded, client credentials in
 * the body, which Google and the sandbox both accept). Bounded by a timeout,
 * response validated, and failures mapped to `GbpError`s whose messages never
 * contain a code, token or secret.
 */
async function postToken(
  backend: GbpOAuthBackend,
  grant: Record<string, string>,
  fetchImpl: typeof fetch
): Promise<TokenGrant> {
  let response: Response;
  try {
    response = await fetchImpl(backend.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: backend.clientId,
        client_secret: backend.clientSecret,
        ...grant,
      }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new GbpApiError("Could not reach the Google sign-in service", null);
  }

  const body: unknown = await response.json().catch(() => null);

  if (response.status >= 500 || response.status === 429) {
    throw new GbpApiError("The Google sign-in service is busy or unavailable", response.status);
  }
  if (!response.ok) {
    throw new GbpOAuthError(
      "The Google sign-in service refused the request",
      safeErrorCode(oauthErrorSchema.safeParse(body).data?.error)
    );
  }

  const parsed = tokenResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new GbpApiError(
      "The Google sign-in service returned an unexpected response",
      response.status
    );
  }
  return {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token ?? null,
    scope: parsed.data.scope ?? null,
  };
}

/** Trade the one-time authorization code (plus its PKCE verifier) for tokens. */
export function exchangeAuthorizationCode(
  backend: GbpOAuthBackend,
  input: { code: string; codeVerifier: string },
  fetchImpl: typeof fetch = fetch
): Promise<TokenGrant> {
  return postToken(
    backend,
    {
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: backend.redirectUri,
      code_verifier: input.codeVerifier,
    },
    fetchImpl
  );
}

/**
 * Ask the backend to revoke a refresh token (RFC 7009). A backend with no
 * revoke endpoint is a no-op. Throws `GbpApiError` when the backend cannot be
 * reached or answers with an error, so the caller decides whether that matters;
 * a token the backend already forgot (HTTP 400 `invalid_token`) counts as done.
 */
export async function revokeRefreshToken(
  backend: GbpOAuthBackend,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!backend.revokeUrl) return;

  let response: Response;
  try {
    response = await fetchImpl(backend.revokeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: refreshToken,
        client_id: backend.clientId,
        client_secret: backend.clientSecret,
      }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new GbpApiError("Could not reach the Google sign-in service", null);
  }
  if (response.ok || response.status === 400) return;
  throw new GbpApiError("The Google sign-in service could not revoke access", response.status);
}

/** Mint a short-lived access token from a stored refresh token. */
export function refreshAccessToken(
  backend: GbpOAuthBackend,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<TokenGrant> {
  return postToken(
    backend,
    { grant_type: "refresh_token", refresh_token: refreshToken },
    fetchImpl
  );
}
