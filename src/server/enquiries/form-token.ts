import { createHmac, timingSafeEqual } from "node:crypto";

/** Forms submitted sooner than this (seconds) are treated as bots. */
export const FORM_TOKEN_MIN_AGE_SEC = 3;
/** Forms older than this (seconds) must be refreshed. */
export const FORM_TOKEN_MAX_AGE_SEC = 2 * 60 * 60;

const LABEL = "foundnearby.enquiry.form-v1";

export type FormTokenCheck =
  | { ok: true; issuedAt: number }
  | { ok: false; reason: "missing" | "tampered" | "too_fresh" | "stale" };

/**
 * HMAC key derived from AUTH_SECRET so tokens die when the secret rotates.
 * Throws when AUTH_SECRET is unset — the public form must not run without it.
 */
function signingKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const secret = env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET is required to sign enquiry form tokens");
  }
  return createHmac("sha256", secret).update(LABEL).digest();
}

function sign(payload: string, env: NodeJS.ProcessEnv = process.env): string {
  return createHmac("sha256", signingKey(env)).update(payload).digest("base64url");
}

/**
 * Issue a short-lived signed token embedding `issuedAt` (unix seconds). Pure
 * aside from reading AUTH_SECRET; the value is put in a hidden form field.
 */
export function issueFormToken(
  nowSec = Math.floor(Date.now() / 1000),
  env: NodeJS.ProcessEnv = process.env
): string {
  const payload = String(nowSec);
  return `${payload}.${sign(payload, env)}`;
}

/**
 * Validate a form token: signature, not younger than FORM_TOKEN_MIN_AGE_SEC,
 * not older than FORM_TOKEN_MAX_AGE_SEC. Timing-safe on the MAC compare.
 */
export function checkFormToken(
  token: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000),
  env: NodeJS.ProcessEnv = process.env
): FormTokenCheck {
  if (!token || typeof token !== "string") {
    return { ok: false, reason: "missing" };
  }
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) {
    return { ok: false, reason: "tampered" };
  }
  const payload = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  const issuedAt = Number(payload);
  if (!Number.isInteger(issuedAt) || issuedAt <= 0) {
    return { ok: false, reason: "tampered" };
  }
  const expected = sign(payload, env);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "tampered" };
  }
  const age = nowSec - issuedAt;
  if (age < FORM_TOKEN_MIN_AGE_SEC) return { ok: false, reason: "too_fresh" };
  if (age > FORM_TOKEN_MAX_AGE_SEC) return { ok: false, reason: "stale" };
  return { ok: true, issuedAt };
}
