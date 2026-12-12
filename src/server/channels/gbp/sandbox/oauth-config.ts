import { parseSecretKey } from "@/lib/secret-box";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import {
  GBP_SCOPE,
  parseRedirectUri,
  type GbpOAuthBackend,
  type GbpOAuthIdentity,
} from "@/server/channels/gbp/oauth/backend";
import { parseSandboxOrigin } from "@/server/channels/gbp/sandbox/hosts";
import { DEFAULT_SANDBOX_API_URL } from "@/server/channels/gbp/sandbox/provider";

/** Sandbox OAuth server (consent, token, revoke). Distinct from the API host. */
export const DEFAULT_SANDBOX_OAUTH_URL = "https://gbpsandbox.com";

/** The hosted sandbox as an OAuth-backed provider. Its data is test data. */
export const SANDBOX_OAUTH_IDENTITY: GbpOAuthIdentity = {
  id: "sandbox",
  displayName: "GBP Sandbox (test data)",
  isSandbox: true,
  capabilities: SANDBOX_CAPABILITIES,
};

/** True when the deployment asks for the sandbox consent flow, even if its config is incomplete. */
export function isSandboxOAuthRequested(
  env: Record<string, string | undefined>
): boolean {
  return Boolean(env.GBP_SANDBOX_OAUTH_CLIENT_ID?.trim());
}

/**
 * Read the sandbox OAuth settings from env. Returns null (fail closed) unless
 * the client id and secret, a valid redirect URI and a 32-byte encryption key
 * are all present and the hosts are safe (https, never Google). An incomplete
 * config must switch GBP off rather than quietly fall back to another
 * credential.
 */
export function readSandboxOAuthConfig(
  env: Record<string, string | undefined>
): GbpOAuthBackend | null {
  const clientId = env.GBP_SANDBOX_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GBP_SANDBOX_OAUTH_CLIENT_SECRET?.trim();
  const redirectUri = parseRedirectUri(env.GBP_SANDBOX_OAUTH_REDIRECT_URI);
  const encryptionKey = parseSecretKey(env.GBP_TOKEN_ENCRYPTION_KEY);
  const oauthBase = parseSandboxOrigin(
    env.GBP_SANDBOX_OAUTH_BASE_URL,
    DEFAULT_SANDBOX_OAUTH_URL
  );
  const apiBaseUrl = parseSandboxOrigin(
    env.GBP_SANDBOX_BASE_URL,
    DEFAULT_SANDBOX_API_URL
  );

  if (
    !clientId ||
    !clientSecret ||
    !redirectUri ||
    !encryptionKey ||
    !oauthBase ||
    !apiBaseUrl
  ) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    authorizeUrl: `${oauthBase}/oauth/authorize/`,
    tokenUrl: `${oauthBase}/oauth/token/`,
    // No documented revoke endpoint: disconnecting only forgets the grant here.
    revokeUrl: null,
    redirectUri,
    scope: GBP_SCOPE,
    // The sandbox serves Account Management, Business Information, My Business v4 and Performance from one host.
    accountManagementRoot: apiBaseUrl,
    businessInformationRoot: apiBaseUrl,
    myBusinessRoot: apiBaseUrl,
    performanceRoot: apiBaseUrl,
    encryptionKey,
  };
}
