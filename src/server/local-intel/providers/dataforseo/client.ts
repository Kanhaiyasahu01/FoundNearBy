import {
  LocalIntelAccountError,
  LocalIntelAmbiguousSubmitError,
  LocalIntelApiError,
  LocalIntelResponseError,
  LocalIntelRetryableError,
} from "../../ports/errors";
import type { HttpTransport } from "../../ports/transport";
import { CLIENT_SETTINGS, STATUS_CLASSES, STATUS_CREATED, STATUS_OK } from "./config";
import { envelopeSchema, type Envelope } from "./envelope";

/** What the client needs from outside: the network, a pause and a random number, all injected so tests control them. */
export type ClientDeps = {
  readonly transport: HttpTransport;
  readonly sleep: (ms: number) => Promise<void>;
  /** A number in [0, 1), used to spread retries out. */
  readonly random: () => number;
};

const MESSAGE_LIMIT = 120;
const safeText = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").slice(0, MESSAGE_LIMIT);

/** True for the vendor's own overall status being a success. */
const isOk = (code: number) => code === STATUS_OK || code === STATUS_CREATED;
const inClass = (list: readonly number[], code: number) => list.includes(code);

/**
 * A thin, authenticated client for one DataForSEO host. It parses every answer with the schemas, turns every failure into
 * one of the module's error classes, retries reads with backoff and jitter, and **never retries a POST** (a repeat could
 * buy the same search twice). Messages carry a status code and the vendor's short status text, never a credential, a URL
 * with secrets, or a response body.
 */
export class DataForSeoClient {
  private readonly authorization: string;

  constructor(
    private readonly baseUrl: string,
    login: string,
    password: string,
    private readonly deps: ClientDeps,
  ) {
    this.authorization = `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;
  }

  /** A read. Retried with backoff on a rate limit, a server fault or a network failure. */
  async get(path: string): Promise<Envelope> {
    let attempt = 0;
    for (;;) {
      attempt++;
      try {
        return await this.send("GET", path, undefined);
      } catch (error) {
        const retryable = error instanceof LocalIntelRetryableError || error instanceof LocalIntelAmbiguousSubmitError;
        if (!retryable || attempt >= CLIENT_SETTINGS.readMaxAttempts) {
          // For a read, "outcome unknown" is just "try again later": nothing was bought.
          if (error instanceof LocalIntelAmbiguousSubmitError) throw new LocalIntelRetryableError(error.message);
          throw error;
        }
        const ceiling = Math.min(CLIENT_SETTINGS.retryMaxDelayMs, CLIENT_SETTINGS.retryBaseDelayMs * 2 ** (attempt - 1));
        await this.deps.sleep(Math.round(ceiling * (0.5 + this.deps.random() / 2)));
      }
    }
  }

  /**
   * A paid write. Sent exactly once. A rate limit raises `LocalIntelRetryableError` (nothing was created). A timeout, a
   * network failure or a server fault raises `LocalIntelAmbiguousSubmitError`, because the vendor may have created tasks.
   */
  async post(path: string, body: unknown): Promise<Envelope> {
    return this.send("POST", path, JSON.stringify(body));
  }

  private async send(method: "GET" | "POST", path: string, body: string | undefined): Promise<Envelope> {
    let status: number;
    let bodyText: string;
    try {
      const response = await this.deps.transport({
        method,
        url: `${this.baseUrl}${path}`,
        headers: {
          authorization: this.authorization,
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body,
        timeoutMs: CLIENT_SETTINGS.requestTimeoutMs,
      });
      status = response.status;
      bodyText = response.bodyText;
    } catch {
      // No status and no body: a timeout or a network failure. Whether a POST landed is unknown.
      throw new LocalIntelAmbiguousSubmitError("The request could not be completed (network or timeout)");
    }

    if (status === 401) throw new LocalIntelAccountError("The provider rejected the credentials (HTTP 401)", "credentials");
    if (status === 402) throw new LocalIntelAccountError("The provider reports the account cannot pay for this (HTTP 402)", "account");
    if (status === 429) throw new LocalIntelRetryableError("The provider is rate limiting requests (HTTP 429)");
    if (status >= 500) throw new LocalIntelAmbiguousSubmitError(`The provider had a server fault (HTTP ${status})`);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(bodyText);
    } catch {
      throw new LocalIntelResponseError(`The provider answered with something that is not JSON (HTTP ${status})`);
    }
    const parsed = envelopeSchema.safeParse(parsedJson);
    if (!parsed.success) throw new LocalIntelResponseError("The provider's answer is not in the expected shape");

    const envelope = parsed.data;
    const code = envelope.status_code;
    if (isOk(code) && status < 400) return envelope;
    // The vendor's own status class is checked before the HTTP status, so an account problem that arrives with a 4xx
    // (for example an address not allowed) still stops the run.
    const text = safeText(envelope.status_message);
    if (inClass(STATUS_CLASSES.account, code)) {
      throw new LocalIntelAccountError(`The provider reports an account problem: ${code} ${text}`.trim(), "account");
    }
    if (inClass(STATUS_CLASSES.rateLimited, code)) {
      throw new LocalIntelRetryableError(`The provider is rate limiting requests: ${code} ${text}`.trim());
    }
    if (inClass(STATUS_CLASSES.server, code)) {
      throw new LocalIntelAmbiguousSubmitError(`The provider had a server fault: ${code} ${text}`.trim());
    }
    if (status >= 400) throw new LocalIntelApiError(`The provider refused the request (HTTP ${status}): ${code} ${text}`.trim(), status);
    throw new LocalIntelApiError(`The provider returned an error: ${code} ${text}`.trim(), code);
  }
}
