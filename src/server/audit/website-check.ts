/**
 * Best-effort public check of an owner-supplied website URL.
 *
 * SSRF guardrails: only http(s), block obvious private/metadata hosts, short
 * timeout, and we never follow the response body into the score — only status
 * + whether we saw a title. This is review-only evidence (PUBLIC), not a crawl.
 */

export type WebsiteCheckResult = {
  ok: boolean;
  https: boolean;
  status: number | null;
  title: string | null;
  error: string | null;
};

const BLOCKED_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\.0\.0\.0$/,
  /^\[::1\]$/,
  /^metadata\.google\.internal$/i,
  /^169\.254\./,
];

const FETCH_TIMEOUT_MS = 4_000;

/** True when the hostname looks like a private or link-local target. */
function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(host));
}

/**
 * Probe a website for reachability. Returns a structured result even on
 * failure so the audit can still finish and explain what happened.
 */
export async function checkWebsite(rawUrl: string): Promise<WebsiteCheckResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, https: false, status: null, title: null, error: "Invalid website URL" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, https: false, status: null, title: null, error: "Website must be http or https" };
  }
  if (isBlockedHost(url.hostname)) {
    return { ok: false, https: false, status: null, title: null, error: "Website host is not publicly reachable" };
  }

  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "User-Agent": "FoundNearByAudit/1.0 (+https://localpilot.app)" },
    });

    const https = url.protocol === "https:" || response.url.startsWith("https:");
    let title: string | null = null;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("text/html")) {
      const html = (await response.text()).slice(0, 32_000);
      title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim().slice(0, 120) ?? null;
    }

    return {
      ok: response.ok,
      https,
      status: response.status,
      title,
      error: response.ok ? null : `Website returned HTTP ${response.status}`,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.slice(0, 160) : "Could not reach website";
    return { ok: false, https: url.protocol === "https:", status: null, title: null, error: message };
  }
}
