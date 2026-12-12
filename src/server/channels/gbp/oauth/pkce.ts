import { createHash, randomBytes } from "node:crypto";

/** PKCE pair (RFC 7636): the verifier stays server-side, the challenge goes in the authorize URL. */
export type Pkce = { verifier: string; challenge: string };

/** SHA-256 (`S256`) challenge for a verifier, base64url without padding. */
export function challengeFor(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Fresh PKCE pair from 32 random bytes (a 43-character verifier, the RFC
 * minimum). Used even for confidential clients: it costs nothing and stops a
 * stolen authorization code from being redeemed without the verifier.
 */
export function createPkce(): Pkce {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: challengeFor(verifier) };
}

/** Unguessable `state` value that ties the callback to the browser that started the flow. */
export function createOAuthState(): string {
  return randomBytes(24).toString("base64url");
}
