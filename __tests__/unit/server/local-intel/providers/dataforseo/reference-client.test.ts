import { LocalIntelApiError } from "@/server/local-intel/ports/errors";
import { DataForSeoClient } from "@/server/local-intel/providers/dataforseo/client";
import { DATAFORSEO_HOSTS } from "@/server/local-intel/providers/dataforseo/config";
import { DataForSeoReferenceClient } from "@/server/local-intel/providers/dataforseo/reference-client";
import { SANDBOX_ENV } from "@tests/helpers/local-intel-fake/env";
import { envelope, mapsReplica, scriptedTransport, userData, type Step } from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { providerOn } from "@tests/helpers/local-intel-fake/provider";

function referenceOn(...steps: Step[]) {
  const recorded = scriptedTransport(...steps);
  const live = new DataForSeoClient(DATAFORSEO_HOSTS.live, "login", "password", {
    transport: recorded.transport,
    sleep: async () => undefined,
    random: () => 0,
  });
  return { reference: new DataForSeoReferenceClient(live), calls: recorded.calls };
}

const locationList = (entries: Record<string, unknown>[], overrides: Record<string, unknown> = {}) =>
  envelope([{ id: "t", status_code: 20000, cost: 0, result: entries, ...overrides }]);

describe("DataForSeoReferenceClient: the allowlist", () => {
  it.each(["india", "i", "in/../x", "../x", "", "1n", " ", "in?x=1"])("refuses the country %p before any request is made", async (iso) => {
    const { reference, calls } = referenceOn();
    await expect(reference.locations(iso)).rejects.toBeInstanceOf(LocalIntelApiError);
    expect(calls).toHaveLength(0);
  });

  it("accepts a two-letter country in any case and asks for the lower-case path", async () => {
    const { reference, calls } = referenceOn(locationList([]));
    await reference.locations("IN");
    expect(calls[0].url).toBe("https://api.dataforseo.com/v3/serp/google/locations/in");
  });

  it("only ever sends GET requests to the live host, whatever it reads", async () => {
    const { reference, calls } = referenceOn(userData(1), locationList([]), envelope([{ id: "t", status_code: 20000, cost: 0, result: [] }]));
    await reference.balance();
    await reference.locations("us");
    await reference.languages();
    expect(calls.map((c) => c.method)).toEqual(["GET", "GET", "GET"]);
    expect(calls.every((c) => c.url.startsWith("https://api.dataforseo.com/"))).toBe(true);
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      "/v3/appendix/user_data",
      "/v3/serp/google/locations/us",
      "/v3/serp/google/languages",
    ]);
  });
});

describe("DataForSeoReferenceClient: the cost tripwire", () => {
  it("stops, for good, when a task reports a cost above zero", async () => {
    const { reference, calls } = referenceOn(userData(1, { cost: 0.0001 }), userData(1));
    await expect(reference.balance()).rejects.toBeInstanceOf(LocalIntelApiError);
    await expect(reference.balance()).rejects.toBeInstanceOf(LocalIntelApiError);
    expect(calls).toHaveLength(1); // the second call was refused without a request
  });

  it("stops when the overall answer reports a cost above zero", async () => {
    const { reference, calls } = referenceOn(
      envelope([{ id: "t", status_code: 20000, cost: 0, result: [{ money: { balance: 1 } }] }], { cost: 0.0006 }),
      userData(1),
    );
    await expect(reference.balance()).rejects.toBeInstanceOf(LocalIntelApiError);
    await expect(reference.languages()).rejects.toBeInstanceOf(LocalIntelApiError);
    expect(calls).toHaveLength(1);
  });

  it("does not stop for a cost of exactly zero", async () => {
    const { reference } = referenceOn(userData(1), userData(2));
    await reference.balance();
    await expect(reference.balance()).resolves.toEqual({ balanceMicroUsd: 2_000_000 });
  });
});

describe("DataForSeoReferenceClient: what it reads", () => {
  it("reads the balance in micro-USD, rounding down so it is never overstated", async () => {
    const { reference } = referenceOn(userData(1), userData(0.9999999), userData(0));
    expect(await reference.balance()).toEqual({ balanceMicroUsd: 1_000_000 });
    expect(await reference.balance()).toEqual({ balanceMicroUsd: 999_999 });
    expect(await reference.balance()).toEqual({ balanceMicroUsd: 0 });
  });

  it("rejects an answer with no balance block", async () => {
    const { reference } = referenceOn(envelope([{ id: "t", status_code: 20000, cost: 0, result: [{}] }]));
    await expect(reference.balance()).rejects.toThrow();
  });

  it("reads every location type, including a union territory and a null country", async () => {
    const { reference } = referenceOn(
      locationList([
        { location_code: 2356, location_name: "India", location_type: "Country", country_iso_code: "IN", location_code_parent: null },
        { location_code: 20456, location_name: "Delhi,India", location_type: "Union Territory", country_iso_code: "IN", location_code_parent: 2356 },
        { location_code: 1, location_name: "Odd", location_type: "Neighborhood" },
      ]),
    );
    const locations = await reference.locations("in");
    expect(locations).toEqual([
      { locationCode: 2356, name: "India", type: "Country", countryIso: "IN", parentCode: null },
      { locationCode: 20456, name: "Delhi,India", type: "Union Territory", countryIso: "IN", parentCode: 2356 },
      { locationCode: 1, name: "Odd", type: "Neighborhood", countryIso: null, parentCode: null },
    ]);
  });

  it("rejects a location in the wrong shape rather than guessing", async () => {
    const { reference } = referenceOn(locationList([{ location_code: "x" }]));
    await expect(reference.locations("in")).rejects.toThrow();
  });

  it("reads languages", async () => {
    const { reference } = referenceOn(locationList([{ language_name: "English", language_code: "en" }, { language_name: "Hindi", language_code: "hi" }]));
    expect(await reference.languages()).toEqual([
      { name: "English", code: "en" },
      { name: "Hindi", code: "hi" },
    ]);
  });
});

describe("the balance through the provider, in sandbox mode", () => {
  it("is read from the live host even though paid calls go to the sandbox (the sandbox balance is dummy data)", async () => {
    const replica = mapsReplica();
    const live = scriptedTransport(userData(1));
    const provider = providerOn(async (request) => (request.url.startsWith("https://api.dataforseo.com") ? live.transport(request) : replica.transport(request)), SANDBOX_ENV);
    expect(await provider.accountBalance()).toEqual({ balanceMicroUsd: 1_000_000 });
    expect(live.calls).toHaveLength(1);
    expect(replica.calls).toHaveLength(0);
    await provider.submitMapsRank([{ subjectRef: "s", correlationKey: "k", keyword: "x", languageCode: "en", point: { lat: 1, lng: 1 } }]);
    expect(replica.calls[0].url.startsWith("https://sandbox.dataforseo.com/")).toBe(true);
  });
});
