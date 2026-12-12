import type {
  GbpCapabilities,
  GbpProviderId,
} from "@/server/channels/gbp/types";

/** The one scope both Google and the sandbox grant for Business Profile access. */
export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

/**
 * Who an OAuth-backed provider is. Fixed per backend and independent of
 * whether its env is complete, so an unconfigured provider can still describe
 * itself (and the factory can fail closed).
 */
export type GbpOAuthIdentity = {
  id: Extract<GbpProviderId, "sandbox" | "google">;
  displayName: string;
  /** True for test backends; their data is never shown as real Google evidence. */
  isSandbox: boolean;
  capabilities: GbpCapabilities;
};

/**
 * Everything that differs between the sandbox and real Google for the consent
 * flow: credentials, hosts and the API roots the access token may be sent to.
 * `OAuthGbpProvider` contains no other backend-specific knowledge, so changing
 * `GBP_PROVIDER` swaps a backend without touching product code.
 */
export type GbpOAuthBackend = {
  clientId: string;
  /** Confidential-client secret. Server-only. */
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  /**
   * RFC 7009 revocation endpoint, or null when the backend has none. Fixed in
   * code for Google; a backend without one only forgets the grant locally.
   */
  revokeUrl: string | null;
  /** Must equal a redirect URI registered on the OAuth app, character for character. */
  redirectUri: string;
  scope: string;
  /** Account Management v1 root the access token is sent to. */
  accountManagementRoot: string;
  /** Business Information v1 root the access token is sent to. */
  businessInformationRoot: string;
  /** My Business v4 root (reviews). Google is a separate host; sandbox shares the API origin. */
  myBusinessRoot: string;
  /** Performance v1 root. Google is a separate host; sandbox shares the API origin. */
  performanceRoot: string;
  /** Verifications v1 root (Voice of Merchant state). Google only; a sandbox leaves it out. */
  verificationsRoot?: string;
  /** Place Actions v1 root (booking and ordering links). Google only; a sandbox leaves it out. */
  placeActionsRoot?: string;
  /** 32-byte key that encrypts stored refresh tokens and the pending-flow cookie. */
  encryptionKey: Buffer;
};

/** Accepts https anywhere, or http only for a loopback host (local development). */
export function parseRedirectUri(raw: string | undefined): string | null {
  try {
    const url = new URL(raw?.trim() ?? "");
    const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
      return null;
    }
    if (url.hash) return null;
    return url.toString();
  } catch {
    return null;
  }
}
