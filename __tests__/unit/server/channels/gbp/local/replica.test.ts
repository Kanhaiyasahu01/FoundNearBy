import { GbpApiError, GbpAuthError, GbpUnsupportedError } from "@/server/channels/gbp/errors";
import { LocalGbpProvider } from "@/server/channels/gbp/local/provider";
import {
  createLocalReplicaFetch,
  LOCAL_REPLICA_ORIGIN,
  LOCAL_REPLICA_TOKEN,
} from "@tests/helpers/google-api-fake/replica";
import { createGbpRestClient } from "@/server/channels/gbp/wire/client";
import { buildImportDraft } from "@/server/business/gbp-import-draft";

const owner = { organizationId: "org_1" };

function clientWith(
  fetchImpl: typeof fetch,
  token = LOCAL_REPLICA_TOKEN
) {
  return createGbpRestClient({
    accountManagementRoot: LOCAL_REPLICA_ORIGIN,
    businessInformationRoot: LOCAL_REPLICA_ORIGIN,
    myBusinessRoot: LOCAL_REPLICA_ORIGIN,
    performanceRoot: LOCAL_REPLICA_ORIGIN,
    getBearerToken: async () => token,
    fetchImpl,
    retryDelayMs: 0,
  });
}

describe("local GBP replica through the shared REST client", () => {
  it("serves every fixture location mapped to the domain type", async () => {
    const locations = await new LocalGbpProvider().listLocations(owner);

    expect(locations.map((location) => location.title)).toEqual([
      "Sharma Hair Studio",
      "QuickFix Plumbers",
      "Green Leaf Cafe",
      "Care Dental Clinic",
    ]);
    expect(locations.every((l) => l.accountName === "accounts/1001")).toBe(true);
  });

  it("keeps the verification states and gaps the import review must handle", async () => {
    const [complete, serviceArea, unverified] = await new LocalGbpProvider().listLocations(owner);

    expect(complete.verification).toBe("verified");
    expect(complete.address?.locality).toBe("Pune");
    expect(complete.serviceNames).toEqual(["Haircut", "Hair spa", "Beard trim"]);

    expect(serviceArea.address).toBeNull();
    expect(serviceArea.serviceAreaPlaces).toEqual(["Pune", "Pimpri-Chinchwad"]);
    expect(serviceArea.websiteUri).toBeNull();

    expect(unverified.verification).toBe("unverified");
    expect(unverified.primaryPhone).toBeNull();
    expect(unverified.serviceNames).toEqual([]);
  });

  it("feeds the import draft: complete profile misses nothing, sparse one asks for the gaps", async () => {
    const [complete, , sparse] = await new LocalGbpProvider().listLocations(owner);

    expect(buildImportDraft(complete, null).missing).toEqual([]);
    expect(buildImportDraft(sparse, null).missing.length).toBeGreaterThan(0);
  });

  it("pages with opaque tokens until every location is read", async () => {
    const locations = await clientWith(
      createLocalReplicaFetch({ maxPageSize: 2 })
    ).listLocations();
    expect(locations).toHaveLength(4);
  });

  it("stops at the client's page bound instead of looping on a huge account", async () => {
    // One location per page: the client reads at most 3 pages per account.
    const locations = await clientWith(
      createLocalReplicaFetch({ maxPageSize: 1 })
    ).listLocations();
    expect(locations).toHaveLength(3);
  });

  it("rejects calls without the replica credential like Google would", async () => {
    await expect(
      clientWith(createLocalReplicaFetch(), "a-google-token").listLocations()
    ).rejects.toBeInstanceOf(GbpAuthError);
  });

  it("requires a readMask and returns only the masked fields", async () => {
    const replica = createLocalReplicaFetch();
    const headers = { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` };
    const base = `${LOCAL_REPLICA_ORIGIN}/v1/accounts/1001/locations`;

    const missing = await replica(base, { headers });
    expect(missing.status).toBe(400);

    const masked = await replica(`${base}?readMask=title`, { headers });
    const body = (await masked.json()) as { locations: Record<string, unknown>[] };
    expect(Object.keys(body.locations[0]).sort()).toEqual(["name", "title"]);
  });

  it("answers an invalid page token with INVALID_ARGUMENT and unknown paths with 404", async () => {
    const replica = createLocalReplicaFetch();
    const headers = { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` };
    const base = `${LOCAL_REPLICA_ORIGIN}/v1/accounts/1001/locations?readMask=title`;

    expect((await replica(`${base}&pageToken=garbage`, { headers })).status).toBe(400);
    expect((await replica(`${LOCAL_REPLICA_ORIGIN}/v4/other`, { headers })).status).toBe(404);
  });

  it("surfaces a bad replica response as a GbpApiError, not a crash", async () => {
    const broken: typeof fetch = async () =>
      new Response(JSON.stringify({ accounts: [{ name: "../evil" }] }), {
        status: 200,
      });
    await expect(clientWith(broken).listLocations()).rejects.toBeInstanceOf(GbpApiError);
  });
});

describe("LocalGbpProvider", () => {
  it("is always ready, labelled as test data, and read-only", async () => {
    const provider = new LocalGbpProvider();
    expect(provider.isConfigured()).toBe(true);
    expect(provider.isSandbox).toBe(true);
    expect(provider.id).toBe("local");
    expect(provider.capabilities().writeProfile).toBe("unsupported");
    await expect(provider.beginConnect(owner)).resolves.toEqual({ kind: "ready" });
  });
});

describe("local GBP replica: categories", () => {
  const options = { regionCode: "IN", languageCode: "en" };

  it("the local backend serves no category list: it refuses instead of inventing one", async () => {
    await expect(new LocalGbpProvider().searchCategories(owner, "salon")).rejects.toBeInstanceOf(
      GbpUnsupportedError
    );
  });

  it("searches the small offline catalog by name", async () => {
    const found = await clientWith(createLocalReplicaFetch()).searchCategories("salon", options);
    expect(found.map((c) => c.displayName)).toEqual(
      expect.arrayContaining(["Hair salon", "Beauty salon", "Nail salon"])
    );
    expect(found.every((c) => c.id.startsWith("categories/gcid:"))).toBe(true);
  });

  it("serves fixture categories with ids", async () => {
    const [salon] = await clientWith(createLocalReplicaFetch()).listLocations();
    expect(salon.categories.primary?.id).toBe("categories/gcid:hair_salon");
    expect(salon.categories.additional.map((c) => c.id)).toEqual(["categories/gcid:beauty_salon"]);
  });

  it("enforces Google's rule: only the whole category block can be written", async () => {
    const fetchImpl = createLocalReplicaFetch();
    const client = clientWith(fetchImpl);

    await client.updateLocation("locations/2001", {
      categories: {
        primaryId: "categories/gcid:hair_salon",
        additionalIds: ["categories/gcid:spa", "categories/gcid:nail_salon"],
      },
    });
    const [after] = await client.listLocations();
    expect(after.categories.additional.map((c) => c.id)).toEqual([
      "categories/gcid:spa",
      "categories/gcid:nail_salon",
    ]);

    // Either half alone is a 400, like real Google.
    const url = new URL("/v1/locations/2001", LOCAL_REPLICA_ORIGIN);
    url.searchParams.set("updateMask", "categories.additionalCategories");
    const response = await fetchImpl(url, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
      body: JSON.stringify({ categories: { additionalCategories: [] } }),
    });
    expect(response.status).toBe(400);
  });

  it("requires the search parameters Google requires", async () => {
    const fetchImpl = createLocalReplicaFetch();
    const url = new URL("/v1/categories", LOCAL_REPLICA_ORIGIN);
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
    });
    expect(response.status).toBe(400);
    void options;
  });
});

describe("local GBP replica: services", () => {
  const dentist = "locations/2004";

  it("adds a service and keeps the structured, priced and labelled items it does not model", async () => {
    const fetchImpl = createLocalReplicaFetch();
    const client = clientWith(fetchImpl);
    const raw = async () => {
      const url = new URL(`/v1/${dentist}`, LOCAL_REPLICA_ORIGIN);
      url.searchParams.set("readMask", "serviceItems");
      const response = await fetchImpl(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
      });
      return (await response.json()).serviceItems as Record<string, unknown>[];
    };
    const before = await raw();

    await client.updateLocation(dentist, { addServices: [{ name: "Wisdom tooth removal", description: "Day-care." }] });

    const after = await raw();
    expect(after).toHaveLength(before.length + 1);
    // Every original item is back, byte for byte (price, structured id, language code).
    expect(after.slice(0, before.length)).toEqual(before);
    expect(JSON.stringify(after)).toContain("job_type_id:braces");
    expect(JSON.stringify(after)).toContain('"units":"25000"');
    expect(after[after.length - 1]).toEqual({
      freeFormServiceItem: {
        category: "categories/gcid:dentist",
        label: { displayName: "Wisdom tooth removal", description: "Day-care." },
      },
    });
  });

  it("does not add a duplicate of a free-form label or of a predefined service", async () => {
    const client = clientWith(createLocalReplicaFetch());
    await client.updateLocation(dentist, {
      addServices: [{ name: "dental CHECKUP" }, { name: "Braces" }, { name: "Root canal treatment" }, { name: "Scaling" }],
    });
    const [, , , dental] = await client.listLocations();
    expect(dental.serviceNames.filter((n) => n.toLowerCase() === "dental checkup")).toHaveLength(1);
    expect(dental.serviceNames).toContain("Scaling");
    // "Braces" is a predefined service the listing already has, so it is shown (resolved from
    // its structured id) but never added a second time as a free-form one.
    expect(dental.serviceNames.filter((n) => n === "Braces")).toHaveLength(1);
    expect(dental.serviceNames).not.toContain("Root canal treatment");
  });

  it("exposes eligibility and the category's predefined services", async () => {
    const locations = await clientWith(createLocalReplicaFetch()).listLocations();
    const cafe = locations.find((l) => l.title === "Green Leaf Cafe");
    const dental = locations.find((l) => l.title === "Care Dental Clinic");
    expect(cafe?.canModifyServices).toBe(false);
    expect(dental?.canModifyServices).toBe(true);
    expect(dental?.predefinedServiceNames).toEqual(["Braces", "Root canal treatment"]);
  });

  it("refuses a service write on a listing that cannot modify its service list", async () => {
    const client = clientWith(createLocalReplicaFetch());
    await expect(
      client.updateLocation("locations/2003", { addServices: [{ name: "Espresso" }] })
    ).rejects.toThrow(/cannot modify|categor/i);
  });

  it("enforces Google's strictness: unknown field names, a bad category, a missing label", async () => {
    const fetchImpl = createLocalReplicaFetch();
    const patch = async (items: unknown) => {
      const url = new URL(`/v1/${dentist}`, LOCAL_REPLICA_ORIGIN);
      url.searchParams.set("updateMask", "serviceItems");
      return fetchImpl(url, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
        body: JSON.stringify({ serviceItems: items }),
      });
    };
    const label = { displayName: "X" };
    expect((await patch([{ freeFormServiceItem: { categoryId: "gcid:dentist", label } }])).status).toBe(400);
    expect((await patch([{ freeFormServiceItem: { category: "categories/gcid:nope", label } }])).status).toBe(400);
    expect((await patch([{ freeFormServiceItem: { category: "categories/gcid:dentist", label: {} } }])).status).toBe(400);
    expect((await patch([{ freeFormServiceItem: { category: "categories/gcid:dentist", label }, structuredServiceItem: { serviceTypeId: "t" } }])).status).toBe(400);
    expect((await patch([{ freeFormServiceItem: { category: "categories/gcid:dentist", label } }])).status).toBe(200);
  });
});
