import {
  LocalIntelAccountError,
  LocalIntelAmbiguousSubmitError,
  LocalIntelApiError,
  LocalIntelResponseError,
  LocalIntelRetryableError,
} from "@/server/local-intel/ports/errors";
import { DataForSeoClient } from "@/server/local-intel/providers/dataforseo/client";
import { CLIENT_SETTINGS } from "@/server/local-intel/providers/dataforseo/config";
import { FAKE_BASIC_AUTH, FAKE_LOGIN, FAKE_PASSWORD } from "@tests/helpers/local-intel-fake/env";
import { envelope, json, scriptedTransport, type Step } from "@tests/helpers/local-intel-fake/dataforseo-replica";

const HOST = "https://sandbox.dataforseo.com";

function makeClient(...steps: Step[]) {
  const recorded = scriptedTransport(...steps);
  const delays: number[] = [];
  const client = new DataForSeoClient(HOST, FAKE_LOGIN, FAKE_PASSWORD, {
    transport: recorded.transport,
    sleep: async (ms) => {
      delays.push(ms);
    },
    random: () => 0,
  });
  return { client, calls: recorded.calls, delays };
}

const ok = () => envelope([{ id: "t", status_code: 20000 }]);

/** Runs a promise that must reject and returns the error, so message checks always run. */
async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected a rejection");
}

describe("DataForSeoClient requests", () => {
  it("sends Basic auth, JSON headers and the right URL for a read", async () => {
    const { client, calls } = makeClient(ok());
    await client.get("/v3/appendix/user_data");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "GET", url: `${HOST}/v3/appendix/user_data`, timeoutMs: CLIENT_SETTINGS.requestTimeoutMs });
    expect(calls[0].headers.authorization).toBe(FAKE_BASIC_AUTH);
    expect(calls[0].body).toBeUndefined();
  });

  it("sends a JSON body for a write", async () => {
    const { client, calls } = makeClient(ok());
    await client.post("/v3/x", [{ keyword: "k" }]);
    expect(calls[0]).toMatchObject({ method: "POST", body: JSON.stringify([{ keyword: "k" }]) });
    expect(calls[0].headers["content-type"]).toBe("application/json");
  });

  it("returns the parsed answer and drops unknown fields", async () => {
    const { client } = makeClient(json({ status_code: 20000, tasks: [{ status_code: 20000, surprise: "x" }], extra: 1 }));
    const result = await client.get("/p");
    expect(result.tasks?.[0]).toEqual({ status_code: 20000 });
    expect(result).not.toHaveProperty("extra");
  });
});

describe("DataForSeoClient error mapping", () => {
  const cases: [string, Step, new (...args: never[]) => Error][] = [
    ["HTTP 401", json({}, 401), LocalIntelAccountError],
    ["HTTP 402", json({}, 402), LocalIntelAccountError],
    ["HTTP 429", json({}, 429), LocalIntelRetryableError],
    ["HTTP 500", json({}, 500), LocalIntelAmbiguousSubmitError],
    ["HTTP 503", json({}, 503), LocalIntelAmbiguousSubmitError],
    ["an account status inside a 200", json({ status_code: 40200, status_message: "Payment Required" }), LocalIntelAccountError],
    ["a rate-limit status inside a 200", json({ status_code: 40202, status_message: "Rate limit" }), LocalIntelRetryableError],
    ["a server status inside a 200", json({ status_code: 50301, status_message: "Unavailable" }), LocalIntelAmbiguousSubmitError],
    ["another error status", json({ status_code: 40501, status_message: "Invalid field" }), LocalIntelApiError],
    ["a 400 with JSON", json({ status_code: 40000, status_message: "bad" }, 400), LocalIntelApiError],
    ["an account status carried by an HTTP 403", json({ status_code: 40207, status_message: "IP not allowed" }, 403), LocalIntelAccountError],
    ["a rate-limit status carried by an HTTP 400", json({ status_code: 40202, status_message: "Rate" }, 400), LocalIntelRetryableError],
    ["a body that is not JSON", { status: 200, bodyText: "<html>oops</html>" }, LocalIntelResponseError],
    ["a body in the wrong shape", json({ nothing: true }), LocalIntelResponseError],
    ["a network failure", new Error("ECONNRESET"), LocalIntelAmbiguousSubmitError],
  ];

  it.each(cases)("maps %s for a write, and never retries it", async (_name, step, expected) => {
    const { client, calls } = makeClient(step);
    const error = await rejection(client.post("/v3/x", []));
    expect(error).toBeInstanceOf(expected);
    expect(calls).toHaveLength(1);
  });

  it.each(cases)("never leaks the credentials in an error for %s", async (_name, step) => {
    const { client } = makeClient(step, step, step);
    const error = await rejection(client.get("/p"));
    const text = `${error.name} ${error.message}`;
    expect(text).not.toContain(FAKE_PASSWORD);
    expect(text).not.toContain(FAKE_LOGIN);
    expect(text).not.toContain(FAKE_BASIC_AUTH);
    expect(text).not.toContain("ECONNRESET");
  });

  it("keeps the vendor's short status text and code in an API error", async () => {
    const { client } = makeClient(json({ status_code: 40501, status_message: "Invalid Field: 'x'." }));
    const error = await rejection(client.post("/p", []));
    expect(error).toBeInstanceOf(LocalIntelApiError);
    expect((error as LocalIntelApiError).status).toBe(40501);
    expect(error.message).toContain("40501");
  });

  it("tells credentials apart from other account problems", async () => {
    const { client } = makeClient(json({}, 401));
    const error = (await rejection(client.get("/p"))) as LocalIntelAccountError;
    expect(error.reason).toBe("credentials");
  });
});

describe("DataForSeoClient read retries", () => {
  it("retries a rate limit with growing, capped backoff and then succeeds", async () => {
    const { client, calls, delays } = makeClient(json({}, 429), json({}, 429), ok());
    await client.get("/p");
    expect(calls).toHaveLength(3);
    expect(delays).toEqual([250, 500]); // random() is 0, so each wait is half its ceiling
  });

  it("gives up after the attempt limit and says it is safe to try later", async () => {
    const { client, calls } = makeClient(json({}, 503), json({}, 503), json({}, 503), ok());
    const error = await rejection(client.get("/p"));
    expect(error).toBeInstanceOf(LocalIntelRetryableError);
    expect(calls).toHaveLength(CLIENT_SETTINGS.readMaxAttempts);
  });

  it("retries a network failure on a read, then reports it as retryable (nothing was bought)", async () => {
    const { client, calls } = makeClient(new Error("down"), new Error("down"), new Error("down"));
    const error = await rejection(client.get("/p"));
    expect(error).toBeInstanceOf(LocalIntelRetryableError);
    expect(calls).toHaveLength(3);
  });

  it("does not retry an account problem", async () => {
    const { client, calls, delays } = makeClient(json({}, 401), ok());
    await rejection(client.get("/p"));
    expect(calls).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it("does not retry a plain API error", async () => {
    const { client, calls } = makeClient(json({ status_code: 40501, status_message: "x" }), ok());
    await rejection(client.get("/p"));
    expect(calls).toHaveLength(1);
  });

  it("never waits longer than the cap", async () => {
    const recorded = scriptedTransport(...Array.from({ length: 3 }, () => json({}, 429)));
    const delays: number[] = [];
    const client = new DataForSeoClient(HOST, FAKE_LOGIN, FAKE_PASSWORD, {
      transport: recorded.transport,
      sleep: async (ms) => {
        delays.push(ms);
      },
      random: () => 0.999,
    });
    await rejection(client.get("/p"));
    expect(Math.max(...delays)).toBeLessThanOrEqual(CLIENT_SETTINGS.retryMaxDelayMs);
  });
});
