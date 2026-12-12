import type { HttpTransport } from "../../ports/transport";

/**
 * The real network wiring: an `HttpTransport` backed by a `fetch` function that is passed in. The factory hands it the
 * global one; nothing else in the module calls `fetch` (rule 5). Never caches, and gives up after the request's timeout.
 */
export function createFetchTransport(fetchImpl: typeof fetch): HttpTransport {
  return async (request) => {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: { ...request.headers },
      body: request.body,
      cache: "no-store",
      signal: AbortSignal.timeout(request.timeoutMs),
    });
    return { status: response.status, bodyText: await response.text() };
  };
}
