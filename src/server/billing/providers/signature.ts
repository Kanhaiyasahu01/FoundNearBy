import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time check that `signature` is the hex HMAC-SHA256 of `payload`. */
export function isHmacSha256(payload: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("hex"));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
