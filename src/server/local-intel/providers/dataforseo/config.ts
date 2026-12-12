import "server-only";

/**
 * Everything DataForSEO-specific that is settings: the environment variables read, the two hosts, the endpoint paths and
 * the vendor's status-code classes. This is the one place that reads the vendor's credentials (rule 8 and 34).
 */

/** Which DataForSEO environment to talk to. Sandbox is free and answers with sample data; live costs real money. */
export type DataForSeoMode = "sandbox" | "live";

/** The only two hosts the adapter will ever call. Credentials are never sent anywhere else (rule 11). */
export const DATAFORSEO_HOSTS = {
  sandbox: "https://sandbox.dataforseo.com",
  live: "https://api.dataforseo.com",
} as const satisfies Record<DataForSeoMode, string>;

/** A complete, usable configuration. Null from `readDataForSeoConfig` means "not set up". */
export type DataForSeoConfig = {
  readonly login: string;
  readonly password: string;
  readonly mode: DataForSeoMode;
  readonly baseUrl: string;
};

/**
 * Reads `LOCAL_INTEL_DATAFORSEO_LOGIN`, `_PASSWORD` and `_ENV` (`sandbox` or `live`). Returns null if any is missing,
 * blank or unrecognised: there is no default environment, because a wrong guess could spend money (rule 8).
 */
export function readDataForSeoConfig(env: Record<string, string | undefined>): DataForSeoConfig | null {
  const login = env.LOCAL_INTEL_DATAFORSEO_LOGIN?.trim();
  const password = env.LOCAL_INTEL_DATAFORSEO_PASSWORD?.trim();
  const mode = env.LOCAL_INTEL_DATAFORSEO_ENV?.trim().toLowerCase();
  if (!login || !password) return null;
  if (mode !== "sandbox" && mode !== "live") return null;
  return { login, password, mode, baseUrl: DATAFORSEO_HOSTS[mode] };
}

/**
 * Endpoint paths and batch limits. Sources: the Maps task_post and task_get docs
 * (https://docs.dataforseo.com/v3/serp/google/maps/task_post/), read through the OpenGMB reference on 2026-10-24 and
 * exercised on the sandbox on 2026-11-27 (the 14-of-14 probe). The free reference paths were exercised live in R0.
 */
export const DATAFORSEO_ENDPOINTS = {
  mapsTaskPost: "/v3/serp/google/maps/task_post",
  mapsTaskGet: "/v3/serp/google/maps/task_get/advanced/",
  userData: "/v3/appendix/user_data",
  languages: "/v3/serp/google/languages",
  locationsPrefix: "/v3/serp/google/locations/",
  /** Most tasks one task_post may carry. */
  maxTasksPerPost: 100,
  /** Longest `tag` the vendor accepts. */
  maxTagChars: 255,
} as const;

/** "Task ok" and "task created" status codes. */
export const STATUS_OK = 20000;
/** A task was created in the queue. */
export const STATUS_CREATED = 20100;

/**
 * The vendor's status-code classes (https://docs.dataforseo.com/v3/appendix/errors/). Taken from OpenGMB's reference,
 * which read them on 2026-10-24; not re-read by us. `rateLimited` means the request was refused before any work, so
 * nothing was bought. `server` means a fault where a submit's outcome is unknown.
 */
export const STATUS_CLASSES = {
  account: [40100, 40104, 40200, 40201, 40203, 40207, 40210],
  rateLimited: [40202, 40209],
  server: [50000, 50301, 50303, 50401],
  notReady: [40601, 40602],
} as const;

/** How the client behaves. These are our choices, not vendor facts. */
export const CLIENT_SETTINGS = {
  requestTimeoutMs: 60_000,
  /** Reads (and only reads) are retried. A paid submit is never retried inside the adapter. */
  readMaxAttempts: 3,
  retryBaseDelayMs: 500,
  retryMaxDelayMs: 8_000,
} as const;
