import { parseSecretKey } from "@/lib/secret-box";
import { GOOGLE_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import {
  GBP_SCOPE,
  parseRedirectUri,
  type GbpOAuthBackend,
  type GbpOAuthIdentity,
} from "@/server/channels/gbp/oauth/backend";

/**
 * Real Google hosts. Fixed in code on purpose: no env var can point the
 * owner's Google token (or our client secret) at another host.
 */
export const GOOGLE_GBP_ENDPOINTS = {
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  revokeUrl: "https://oauth2.googleapis.com/revoke",
  // Google serves these APIs from different hosts; the sandbox collapses them.
  accountManagementRoot: "https://mybusinessaccountmanagement.googleapis.com",
  businessInformationRoot: "https://mybusinessbusinessinformation.googleapis.com",
  myBusinessRoot: "https://mybusiness.googleapis.com",
  performanceRoot: "https://businessprofileperformance.googleapis.com",
  verificationsRoot: "https://mybusinessverifications.googleapis.com",
  placeActionsRoot: "https://mybusinessplaceactions.googleapis.com",
} as const;

/** Real Google Business Profile. Data from it may be shown as Google evidence. */
export const GOOGLE_OAUTH_IDENTITY: GbpOAuthIdentity = {
  id: "google",
  displayName: "Google Business Profile",
  isSandbox: false,
  capabilities: GOOGLE_CAPABILITIES,
};

/**
 * Read the real-Google OAuth settings from env. Returns null (fail closed)
 * unless the client id and secret, a valid redirect URI and a 32-byte
 * encryption key are all present. These are deliberately separate from
 * `AUTH_GOOGLE_*`: sign-in stays profile-only, and Business Profile access is
 * a different, sensitive scope granted in its own consent step. The same
 * Google Cloud project may own both clients.
 */
export function readGoogleOAuthConfig(
  env: Record<string, string | undefined>
): GbpOAuthBackend | null {
  const clientId = env.GBP_GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GBP_GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const redirectUri = parseRedirectUri(env.GBP_GOOGLE_OAUTH_REDIRECT_URI);
  const encryptionKey = parseSecretKey(env.GBP_TOKEN_ENCRYPTION_KEY);

  if (!clientId || !clientSecret || !redirectUri || !encryptionKey) return null;

  return {
    clientId,
    clientSecret,
    redirectUri,
    scope: GBP_SCOPE,
    encryptionKey,
    ...GOOGLE_GBP_ENDPOINTS,
  };
}
