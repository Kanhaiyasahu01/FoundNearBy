import { GbpApiError, GbpUnsupportedError } from "@/server/channels/gbp/errors";
import { LocalGbpProvider } from "@/server/channels/gbp/local/provider";
import {
  createLocalReplicaFetch,
  LOCAL_REPLICA_ORIGIN,
  LOCAL_REPLICA_TOKEN,
} from "@tests/helpers/google-api-fake/replica";
import { SandboxGbpProvider } from "@/server/channels/gbp/sandbox/provider";
import { createGbpRestClient } from "@/server/channels/gbp/wire/client";
import {
  GOOGLE_CAPABILITIES,
  LOCAL_CAPABILITIES,
  SANDBOX_CAPABILITIES,
} from "@/server/channels/gbp/capabilities";

const owner = { organizationId: "org_1" };
const LOC = "locations/2001";

function setup() {
  const fetchImpl = createLocalReplicaFetch();
  const client = createGbpRestClient({
    accountManagementRoot: LOCAL_REPLICA_ORIGIN,
    businessInformationRoot: LOCAL_REPLICA_ORIGIN,
    myBusinessRoot: LOCAL_REPLICA_ORIGIN,
    performanceRoot: LOCAL_REPLICA_ORIGIN,
    getBearerToken: async () => LOCAL_REPLICA_TOKEN,
    fetchImpl,
    retryDelayMs: 0,
  });
  /** A raw request, for rules the typed client refuses to send. */
  const raw = (path: string, init: RequestInit = {}) =>
    fetchImpl(new URL(path, LOCAL_REPLICA_ORIGIN), {
      ...init,
      headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
    });
  return { client, raw };
}

const bool = (id: string, value: boolean) =>
  ({ id, valueType: "BOOL", bool: value, choices: [], unsetChoices: [], uris: [] }) as const;

describe("replica: reading attributes", () => {
  it("returns what is set and the attributes the listing's category allows", async () => {
    const { client } = setup();

    const values = await client.getAttributes(LOC);
    expect(values.map((v) => v.id).sort()).toEqual(["attributes/pay_mobile_nfc", "attributes/wi_fi"]);

    const metas = await client.listAttributeMetadata(LOC);
    expect(metas.map((m) => m.id)).toContain("attributes/pay_credit_card_types_accepted");
    expect(metas.find((m) => m.id === "attributes/wi_fi")?.options).toHaveLength(3);
    expect(metas.find((m) => m.id === "attributes/has_delivery_legacy")?.deprecated).toBe(true);
  });

  it("enforces Google's rule that `parent` cannot be combined with language, region or category", async () => {
    const { raw } = setup();
    expect((await raw(`/v1/attributes?parent=${LOC}&languageCode=en`, { method: "GET" })).status).toBe(400);
    expect((await raw(`/v1/attributes?parent=${LOC}&regionCode=IN`, { method: "GET" })).status).toBe(400);
    expect((await raw(`/v1/attributes?parent=${LOC}`, { method: "GET" })).status).toBe(200);
    // Without a parent, a category and a region are needed.
    expect((await raw(`/v1/attributes`, { method: "GET" })).status).toBe(400);
    expect(
      (await raw(`/v1/attributes?categoryName=categories/gcid:cafe&regionCode=IN`, { method: "GET" })).status
    ).toBe(200);
  });

  it("does not know a location that is not on the account", async () => {
    const { client } = setup();
    await expect(client.getAttributes("locations/9999")).rejects.toMatchObject({ status: 404 });
  });
});

describe("replica: updating attributes touches only the masked ones", () => {
  it("sets a value and reads it back, leaving every other attribute exactly as it was", async () => {
    const { client } = setup();
    const before = await client.getAttributes(LOC);

    await client.updateAttributes(LOC, { set: [bool("attributes/wheelchair_accessible_entrance", true)], unset: [] });

    const after = await client.getAttributes(LOC);
    expect(after.find((v) => v.id === "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
    for (const old of before) {
      expect(after.find((v) => v.id === old.id)).toEqual(old);
    }
  });

  it("changes an existing attribute without disturbing the rest, and removes one by unsetting it", async () => {
    const { client } = setup();

    await client.updateAttributes(LOC, { set: [bool("attributes/pay_mobile_nfc", false)], unset: ["attributes/wi_fi"] });

    const after = await client.getAttributes(LOC);
    expect(after.find((v) => v.id === "attributes/pay_mobile_nfc")?.bool).toBe(false);
    expect(after.some((v) => v.id === "attributes/wi_fi")).toBe(false);
  });

  it("stores multi-choice and link attributes", async () => {
    const { client } = setup();

    await client.updateAttributes(LOC, {
      set: [
        {
          id: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          bool: null,
          choices: ["visa", "rupay"],
          unsetChoices: ["mastercard"],
          uris: [],
        },
        { id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://menu.example/m"] },
      ],
      unset: [],
    });

    const after = await client.getAttributes(LOC);
    const cards = after.find((v) => v.id === "attributes/pay_credit_card_types_accepted");
    expect(cards?.choices).toEqual(["visa", "rupay"]);
    expect(cards?.unsetChoices).toEqual(["mastercard"]);
    expect(after.find((v) => v.id === "attributes/url_menu")?.uris).toEqual(["https://menu.example/m"]);
  });

  it("refuses an attribute the listing's category does not allow, and changes nothing", async () => {
    const { client } = setup();
    const before = await client.getAttributes(LOC);

    await expect(
      client.updateAttributes(LOC, {
        set: [bool("attributes/pay_mobile_nfc", false), bool("attributes/not_allowed_here", true)],
        unset: [],
      })
    ).rejects.toBeInstanceOf(GbpApiError);

    expect(await client.getAttributes(LOC)).toEqual(before);
  });

  it("refuses a value outside the attribute's choices or a non-https link", async () => {
    const { client } = setup();
    await expect(
      client.updateAttributes(LOC, {
        set: [{ id: "attributes/wi_fi", valueType: "ENUM", bool: null, choices: ["super_fast"], unsetChoices: [], uris: [] }],
        unset: [],
      })
    ).rejects.toBeInstanceOf(GbpApiError);
    await expect(
      client.updateAttributes(LOC, {
        set: [{ id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["http://x.example"] }],
        unset: [],
      })
    ).rejects.toBeInstanceOf(GbpApiError);
  });

  it("accepts a deprecated attribute but does not save the change (like Google)", async () => {
    const { client } = setup();
    await client.updateAttributes(LOC, { set: [bool("attributes/has_delivery_legacy", true)], unset: [] });
    expect((await client.getAttributes(LOC)).some((v) => v.id === "attributes/has_delivery_legacy")).toBe(false);
  });

  it("needs the mask, and ignores a body entry that is not in it", async () => {
    const { raw, client } = setup();
    const body = JSON.stringify({
      name: `${LOC}/attributes`,
      attributes: [{ name: "attributes/wheelchair_accessible_entrance", values: [true] }],
    });

    expect((await raw(`/v1/${LOC}/attributes`, { method: "PATCH", body })).status).toBe(400);
    // Named in the body but not in the mask: ignored, not applied.
    expect(
      (await raw(`/v1/${LOC}/attributes?attributeMask=attributes/pay_mobile_nfc`, { method: "PATCH", body })).status
    ).toBe(200);
    const after = await client.getAttributes(LOC);
    expect(after.some((v) => v.id === "attributes/wheelchair_accessible_entrance")).toBe(false);
    // ...and pay_mobile_nfc, in the mask with no entry, was removed.
    expect(after.some((v) => v.id === "attributes/pay_mobile_nfc")).toBe(false);
  });
});

describe("attributes capability per backend", () => {
  it("is supported on real Google only; local and the hosted sandbox honestly refuse", () => {
    expect(LOCAL_CAPABILITIES.attributes).toBe("unsupported");
    expect(GOOGLE_CAPABILITIES.attributes).toBe("supported");
    expect(SANDBOX_CAPABILITIES.attributes).toBe("unsupported");
  });

  it("the sandbox refuses to read or write attributes, never a fake success", async () => {
    const sandbox = new SandboxGbpProvider(null);
    await expect(sandbox.getAttributes(owner, LOC)).rejects.toBeInstanceOf(GbpUnsupportedError);
    await expect(sandbox.listAttributeMetadata(owner, LOC)).rejects.toBeInstanceOf(GbpUnsupportedError);
    await expect(
      sandbox.updateAttributes(owner, LOC, { set: [bool("attributes/a", true)], unset: [] })
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
  });

  it("the local backend serves no attributes at all: it refuses instead of inventing data", async () => {
    const local = new LocalGbpProvider();
    await expect(local.getAttributes(owner, LOC)).rejects.toBeInstanceOf(GbpUnsupportedError);
    await expect(local.listAttributeMetadata(owner, LOC)).rejects.toBeInstanceOf(GbpUnsupportedError);
    await expect(
      local.updateAttributes(owner, LOC, { set: [bool("attributes/pay_mobile_nfc", true)], unset: [] })
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
  });
});
