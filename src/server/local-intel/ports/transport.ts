/**
 * The one way a provider reaches the network. It is injected, so tests swap in a replica and nothing in the module calls
 * a global `fetch` (rule 5 and 13). A transport rejects on a network failure or timeout; it does not interpret the answer.
 */
export type HttpRequest = {
  readonly method: "GET" | "POST";
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  /** A serialised body, for POST. */
  readonly body?: string;
  readonly timeoutMs: number;
};

/** The raw answer: a status and the body as text, so a body that is not valid JSON is handled in one place. */
export type HttpResponse = { readonly status: number; readonly bodyText: string };

/** Sends one request. Rejects on a network error or a timeout. */
export type HttpTransport = (request: HttpRequest) => Promise<HttpResponse>;
