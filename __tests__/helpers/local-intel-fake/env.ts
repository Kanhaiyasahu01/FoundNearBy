/** Fake credentials and settings for adapter tests. They are not real and never reach a network. */

export const FAKE_LOGIN = "tester@example.com";
export const FAKE_PASSWORD = "s3cret-api-pass-123";

/** A fully valid sandbox configuration. */
export const SANDBOX_ENV: Record<string, string> = {
  LOCAL_INTEL_PROVIDER: "dataforseo",
  LOCAL_INTEL_DATAFORSEO_LOGIN: FAKE_LOGIN,
  LOCAL_INTEL_DATAFORSEO_PASSWORD: FAKE_PASSWORD,
  LOCAL_INTEL_DATAFORSEO_ENV: "sandbox",
};

/** The same configuration pointed at the live host. */
export const LIVE_ENV: Record<string, string> = { ...SANDBOX_ENV, LOCAL_INTEL_DATAFORSEO_ENV: "live" };

/** What the Basic authorization header must be for the fake credentials. */
export const FAKE_BASIC_AUTH = `Basic ${Buffer.from(`${FAKE_LOGIN}:${FAKE_PASSWORD}`).toString("base64")}`;
