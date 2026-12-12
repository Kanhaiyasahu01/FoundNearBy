/** Hosts an owner-pasted Google Business Profile / Maps link may use. */
const GOOGLE_PROFILE_HOSTS: ReadonlySet<string> = new Set([
  "google.com",
  "www.google.com",
  "google.co.in",
  "www.google.co.in",
  "maps.google.com",
  "maps.app.goo.gl",
  "goo.gl",
  "g.page",
  "business.google.com",
  "share.google",
]);

/**
 * Validate a pasted Google Business Profile / Google Maps link.
 *
 * We only STORE the link — we never fetch it server-side, which avoids SSRF
 * from owner-supplied URLs. The host allowlist keeps junk out of the record.
 * Returns the normalised https URL, or null when it is not a Google link.
 */
export function normalizeGoogleProfileUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!GOOGLE_PROFILE_HOSTS.has(url.hostname.toLowerCase())) return null;
    url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}
