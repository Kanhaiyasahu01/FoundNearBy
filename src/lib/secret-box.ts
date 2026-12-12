import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;

/**
 * Parse a base64 key (generate with `openssl rand -base64 32`). Returns null
 * unless it decodes to exactly 32 bytes, so a missing or malformed key makes
 * callers fail closed instead of encrypting with a weak one.
 */
export function parseSecretKey(value: string | undefined): Buffer | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const key = Buffer.from(trimmed, "base64");
  return key.length === KEY_BYTES ? key : null;
}

/**
 * Encrypt a short secret (an OAuth refresh token, a pending-flow payload) with
 * AES-256-GCM. The output is a self-describing `v1.<iv>.<tag>.<data>` string,
 * authenticated, so tampering is detected on decrypt. A fresh random IV is used
 * per call.
 */
export function encryptSecret(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}

/**
 * Reverse `encryptSecret`. Returns null for anything malformed, tampered with,
 * or encrypted under a different key; never throws on bad input, so callers
 * handle one failure shape.
 */
export function decryptSecret(payload: string, key: Buffer): string | null {
  const [version, iv, tag, data, extra] = payload.split(".");
  if (version !== VERSION || !iv || !tag || !data || extra !== undefined) {
    return null;
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(iv, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Wrong key, corrupted ciphertext or a bad auth tag all land here.
    return null;
  }
}
