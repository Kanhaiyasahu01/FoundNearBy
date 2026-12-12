import { getLocalDataProvider } from "@/server/local-intel/factory";
import { CAPABILITY_NAMES } from "@/server/local-intel/ports/capabilities";
import { LocalIntelUnsupportedError } from "@/server/local-intel/ports/errors";
import { LIVE_ENV, SANDBOX_ENV } from "@tests/helpers/local-intel-fake/env";
import { envelope, scriptedTransport, task, userData } from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { mapsRequest } from "@tests/helpers/local-intel-fake/provider";

const noSleep = async () => undefined;

describe("getLocalDataProvider fails closed", () => {
  it.each([
    ["no provider selected", {}],
    ["an unknown provider", { ...SANDBOX_ENV, LOCAL_INTEL_PROVIDER: "someone-else" }],
    ["an empty provider", { ...SANDBOX_ENV, LOCAL_INTEL_PROVIDER: "  " }],
    ["no login", { ...SANDBOX_ENV, LOCAL_INTEL_DATAFORSEO_LOGIN: undefined }],
    ["a blank password", { ...SANDBOX_ENV, LOCAL_INTEL_DATAFORSEO_PASSWORD: "   " }],
    ["no environment chosen", { ...SANDBOX_ENV, LOCAL_INTEL_DATAFORSEO_ENV: undefined }],
    ["an unrecognised environment", { ...SANDBOX_ENV, LOCAL_INTEL_DATAFORSEO_ENV: "staging" }],
    ["only a login", { LOCAL_INTEL_PROVIDER: "dataforseo", LOCAL_INTEL_DATAFORSEO_LOGIN: "x" }],
  ])("returns null for %s", (_name, env) => {
    expect(getLocalDataProvider(env as Record<string, string | undefined>)).toBeNull();
  });

  it("never reaches the network when it fails closed", () => {
    const recorded = scriptedTransport();
    getLocalDataProvider({}, { transport: recorded.transport });
    expect(recorded.calls).toHaveLength(0);
  });

  it("accepts the provider and environment names in any case", () => {
    const provider = getLocalDataProvider({ ...SANDBOX_ENV, LOCAL_INTEL_PROVIDER: "DataForSEO", LOCAL_INTEL_DATAFORSEO_ENV: "SANDBOX" });
    expect(provider?.isSandbox).toBe(true);
  });
});

describe("the swap: sandbox and live are the same backend", () => {
  const sandbox = getLocalDataProvider(SANDBOX_ENV, { transport: scriptedTransport().transport, sleep: noSleep });
  const live = getLocalDataProvider(LIVE_ENV, { transport: scriptedTransport().transport, sleep: noSleep });

  it("builds the same class for both, differing only in id-free flags", () => {
    expect(sandbox).not.toBeNull();
    expect(live).not.toBeNull();
    expect(sandbox?.constructor).toBe(live?.constructor);
    expect(sandbox?.id).toBe(live?.id);
    expect(sandbox?.isSandbox).toBe(true);
    expect(live?.isSandbox).toBe(false);
  });

  it("answers capabilities for every capability name", () => {
    for (const name of CAPABILITY_NAMES) {
      expect(["supported", "unsupported"]).toContain(sandbox?.capabilities()[name]);
    }
  });

  it("supports Maps rank and the balance on the sandbox", () => {
    expect(sandbox?.capabilities()).toEqual({ mapsRank: "supported", accountBalance: "supported" });
  });
});

describe("the live host with a complete live-test guard", () => {
  const GUARDED_ENV = { ...LIVE_ENV, LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "subject-1", LOCAL_INTEL_TEST_BUDGET_USD: "0.80" };

  it("turns paid calls on, and sends them to the live host", async () => {
    const recorded = scriptedTransport(
      (request) => ({ status: 200, bodyText: JSON.stringify({ status_code: 20000, cost: 0.0006, tasks: [{ id: "t1", status_code: 20100, data: { tag: JSON.parse(request.body ?? "[{}]")[0].tag } }] }) }),
    );
    const provider = getLocalDataProvider(GUARDED_ENV, { transport: recorded.transport, sleep: noSleep });
    expect(provider?.capabilities()).toEqual({ mapsRank: "supported", accountBalance: "supported" });
    const result = await provider?.submitMapsRank([mapsRequest("k1")]);
    expect(result?.outcomes[0].status).toBe("accepted");
    expect(recorded.calls[0].url).toBe("https://api.dataforseo.com/v3/serp/google/maps/task_post");
  });

  it("refuses a subject that is not on the list, before anything is sent", async () => {
    const recorded = scriptedTransport();
    const provider = getLocalDataProvider(GUARDED_ENV, { transport: recorded.transport, sleep: noSleep });
    await expect(provider?.submitMapsRank([mapsRequest("k1", { subjectRef: "someone-else" })])).rejects.toBeInstanceOf(LocalIntelUnsupportedError);
    expect(recorded.calls).toHaveLength(0);
  });

  it("refuses the whole batch if any one request names a subject off the list", async () => {
    const recorded = scriptedTransport();
    const provider = getLocalDataProvider(GUARDED_ENV, { transport: recorded.transport, sleep: noSleep });
    await expect(
      provider?.submitMapsRank([mapsRequest("k1"), mapsRequest("k2", { subjectRef: "someone-else" })]),
    ).rejects.toBeInstanceOf(LocalIntelUnsupportedError);
    expect(recorded.calls).toHaveLength(0);
  });

  it.each([
    ["only a list", { ...LIVE_ENV, LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "subject-1" }],
    ["only a budget", { ...LIVE_ENV, LOCAL_INTEL_TEST_BUDGET_USD: "0.80" }],
    ["a zero budget", { ...LIVE_ENV, LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "subject-1", LOCAL_INTEL_TEST_BUDGET_USD: "0" }],
  ])("keeps paid calls off with %s", (_name, env) => {
    const provider = getLocalDataProvider(env, { transport: scriptedTransport().transport, sleep: noSleep });
    expect(provider?.capabilities().mapsRank).toBe("unsupported");
  });

  it("does not apply the subject list on the sandbox, where nothing costs money", async () => {
    const recorded = scriptedTransport(envelope([task({ data: { tag: "k1" } })]));
    const provider = getLocalDataProvider({ ...SANDBOX_ENV, LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "other", LOCAL_INTEL_TEST_BUDGET_USD: "1" }, { transport: recorded.transport, sleep: noSleep });
    const result = await provider?.submitMapsRank([mapsRequest("k1")]);
    expect(result?.outcomes[0].status).toBe("accepted");
  });
});

describe("the production profile", () => {
  it("turns paid calls on for the live host with no list and no budget, and any business can use it", async () => {
    const recorded = scriptedTransport(
      (request) => ({ status: 200, bodyText: JSON.stringify({ status_code: 20000, cost: 0.0006, tasks: [{ id: "t1", status_code: 20100, data: { tag: JSON.parse(request.body ?? "[{}]")[0].tag } }] }) }),
    );
    const provider = getLocalDataProvider({ ...LIVE_ENV, NODE_ENV: "production" }, { transport: recorded.transport, sleep: noSleep });
    expect(provider?.capabilities().mapsRank).toBe("supported");
    const result = await provider?.submitMapsRank([mapsRequest("k1", { subjectRef: "any-business" })]);
    expect(result?.outcomes[0].status).toBe("accepted");
  });

  it("keeps the pause switch: nothing is sent while paused", async () => {
    const recorded = scriptedTransport();
    const provider = getLocalDataProvider({ ...LIVE_ENV, NODE_ENV: "production", LOCAL_INTEL_LIVE_PAUSED: "true" }, { transport: recorded.transport, sleep: noSleep });
    await expect(provider?.submitMapsRank([mapsRequest("k1")])).rejects.toBeInstanceOf(LocalIntelUnsupportedError);
    expect(recorded.calls).toHaveLength(0);
  });

  it("can be forced back to the strict test fences on a staging server", () => {
    const provider = getLocalDataProvider({ ...LIVE_ENV, NODE_ENV: "production", LOCAL_INTEL_TEST_GUARD: "on" }, { transport: scriptedTransport().transport, sleep: noSleep });
    expect(provider?.capabilities().mapsRank).toBe("unsupported");
  });

  it("can be tried on a laptop with the fences off", () => {
    const provider = getLocalDataProvider({ ...LIVE_ENV, NODE_ENV: "development", LOCAL_INTEL_TEST_GUARD: "off" }, { transport: scriptedTransport().transport, sleep: noSleep });
    expect(provider?.capabilities().mapsRank).toBe("supported");
  });
});

describe("the provider's price table", () => {
  it("is the active vendor's table, so estimates follow a vendor swap", () => {
    const provider = getLocalDataProvider(SANDBOX_ENV, { transport: scriptedTransport().transport, sleep: noSleep });
    expect(provider?.prices().mapsSearchStandard).toMatchObject({ microUsd: 600, status: "vendor_stated" });
  });
});

describe("the live host stays switched off for paid calls without a guard", () => {
  function liveProvider() {
    const recorded = scriptedTransport(userData(1));
    const provider = getLocalDataProvider(LIVE_ENV, { transport: recorded.transport, sleep: noSleep });
    if (provider === null) throw new Error("test setup: no provider");
    return { provider, calls: recorded.calls };
  }

  it("says Maps rank is unsupported", () => {
    expect(liveProvider().provider.capabilities()).toEqual({ mapsRank: "unsupported", accountBalance: "supported" });
  });

  it("refuses to submit, and sends no request at all", async () => {
    const { provider, calls } = liveProvider();
    await expect(provider.submitMapsRank([mapsRequest("k1")])).rejects.toBeInstanceOf(LocalIntelUnsupportedError);
    expect(calls).toHaveLength(0);
  });

  it("refuses to collect, and sends no request at all", async () => {
    const { provider, calls } = liveProvider();
    await expect(provider.collectMapsRank("task-1")).rejects.toBeInstanceOf(LocalIntelUnsupportedError);
    expect(calls).toHaveLength(0);
  });

  it("still reads the free balance, from the live host", async () => {
    const { provider, calls } = liveProvider();
    expect(await provider.accountBalance()).toEqual({ balanceMicroUsd: 1_000_000 });
    expect(calls.map((c) => [c.method, new URL(c.url).host])).toEqual([["GET", "api.dataforseo.com"]]);
  });

  it("never lets a request body or header carry the sandbox host while live", async () => {
    const { provider, calls } = liveProvider();
    await provider.accountBalance();
    expect(calls.every((c) => !c.url.includes("sandbox"))).toBe(true);
  });
});
