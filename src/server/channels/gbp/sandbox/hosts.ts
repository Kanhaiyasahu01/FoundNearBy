/**
 * Validate a sandbox origin from env. Accepts only https and refuses any Google
 * host, so a sandbox credential (token, client secret, authorization code) can
 * never be sent to Google by a misconfigured URL. Returns the bare origin, or
 * null (callers fail closed) when the value is unusable.
 */
export function parseSandboxOrigin(
  raw: string | undefined,
  fallback: string
): string | null {
  try {
    const url = new URL(raw?.trim() || fallback);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:") return null;
    if (host.endsWith("googleapis.com") || host.endsWith("google.com")) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}
