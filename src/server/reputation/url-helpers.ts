/**
 * Pure URL helpers for review-request links (no Prisma). Safe for unit tests.
 */

/** Public write-a-review URL when we have a real Places placeId. */
export function googleWriteReviewUrl(placeId: string): string {
  const trimmed = placeId.trim();
  if (!trimmed) {
    throw new Error("placeId is required for a Google write-a-review URL");
  }
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(trimmed)}`;
}

/**
 * The business's page on Google Maps, in Google's documented Maps URL form. The place ID picks the
 * place; the name is only the text Google requires beside it. No API key and no API call.
 */
export function googleMapsPlaceUrl(placeId: string, name: string): string {
  const id = placeId.trim();
  if (!id) throw new Error("placeId is required for a Google Maps URL");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name.trim() || "Business")}&query_place_id=${encodeURIComponent(id)}`;
}

/** Turn-by-turn directions to the business, in Google's documented Maps URL form (no key, no API call). */
export function googleDirectionsUrl(placeId: string, name: string): string {
  const id = placeId.trim();
  if (!id) throw new Error("placeId is required for a Google directions URL");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(name.trim() || "Business")}&destination_place_id=${encodeURIComponent(id)}`;
}

/** App origin for owner-facing short links (AUTH_URL wins in production). */
export function reviewRequestAppOrigin(
  env: NodeJS.ProcessEnv = process.env
): string {
  const raw =
    env.AUTH_URL?.trim() ||
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

/** Absolute FoundNearBy short URL for one token. */
export function reviewRequestPublicUrl(
  token: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  return `${reviewRequestAppOrigin(env)}/r/${token}`;
}

/**
 * Whether a link can be opened by a customer's phone: a real https address, not localhost, a
 * private network address or a plain-http development URL.
 */
export function isPublicHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "[::1]") return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * The link to send to customers. FoundNearBy's short link when the app is on a public https address
 * (it counts clicks, then opens Google's review page); otherwise Google's review page directly, so
 * a link made on a development machine never points at localhost. Null when there is no Google
 * review page to open.
 */
export function reviewShareUrl(input: { shortUrl: string; googleReviewUrl: string | null }): string | null {
  if (!input.googleReviewUrl) return null;
  return isPublicHttpsUrl(input.shortUrl) ? input.shortUrl : input.googleReviewUrl;
}
