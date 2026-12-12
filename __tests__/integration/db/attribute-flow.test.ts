import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import { readSandboxOAuthConfig } from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { GbpAttributeValue } from "@/server/channels/gbp/types";
import type { JobContext } from "@/server/jobs/types";

/**
 * Attributes through the real approval flow (ADR 0030): the owner's change is
 * proposed as ONE partial action, approved, applied with a masked write that
 * touches only those attributes, and confirmed by reading attributes back.
 * Everything but Google is real; Google is the offline replica, which enforces
 * Google's attribute rules.
 */
let activeProvider: GbpProvider | null = null;
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => activeProvider,
}));

const backend = readSandboxOAuthConfig({
  GBP_SANDBOX_OAUTH_CLIENT_ID: "client-1",
  GBP_SANDBOX_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://localhost:3000/api/gbp/oauth/callback",
  GBP_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
})!;

// Its own prefix (action-flow uses `af_`): two files that start in the same millisecond must not
// build the same listing ids, or the unique key on a listing's external id fails.
const run = `atf_${Date.now().toString(36)}`;
const COUNT = 16;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({ ...LOCAL_LOCATIONS[3], name: listingName(n) }));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };

/** A test-backend identity that, unlike the hosted sandbox, supports attributes. */
function makeProvider(attributes: "supported" | "unsupported" = "supported") {
  const replica = createLocalReplicaFetch({ locations: LISTINGS });
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
      return new Response(JSON.stringify({ access_token: "access-1" }), { status: 200 });
    }
    return replica(input, { ...init, headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` } });
  };
  return new OAuthGbpProvider(
    {
      id: "sandbox",
      displayName: "Test (attributes)",
      isSandbox: true,
      capabilities: { ...SANDBOX_CAPABILITIES, attributes },
    },
    { backend, store: memoryTokenStore("refresh-1"), fetchImpl }
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describeWithTestDatabase("attributes approval flow (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const resource = listingName(seq);
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Dentist",
            type: "STOREFRONT",
            // With a description, detection never calls the AI drafting service.
            description: "Care Dental Clinic",
            locations: {
              create: {
                city: "Pune",
                isPrimary: true,
                phone: "+919000000000",
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    source: "IMPORTED",
                    externalId: `sandbox:${resource}`,
                  },
                },
              },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return { organizationId: org.id, businessId: org.businesses[0].id, resource };
  }

  async function propose(businessId: string, changes: import("@/server/actions/attribute-change").AttributeChange[]) {
    const { proposeAttributeChange } = await import("@/server/actions/attribute-proposal");
    return proposeAttributeChange(businessId, changes);
  }

  async function proposed(businessId: string, changes: import("@/server/actions/attribute-change").AttributeChange[]) {
    const result = await propose(businessId, changes);
    if (!result.ok) throw new Error(result.error);
    return result.actionId;
  }

  async function payloadOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    const row = await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { payload: true } });
    return row.payload as { value: string; current: string };
  }

  /** What the Approve button does for attributes: approve exactly the stored proposal. */
  async function approve(actionId: string) {
    const { transitionAction } = await import("@/server/actions/store");
    const { value } = await payloadOf(actionId);
    await transitionAction(actionId, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "attributes", value },
      approvedAt: new Date(),
    });
  }

  async function apply(actionId: string) {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    await handleGbpApply({ actionId }, ctx);
  }

  async function statusOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, lastError: true },
    });
  }

  const read = (organizationId: string, resource: string) =>
    activeProvider!.getAttributes({ organizationId }, resource);
  const byId = (values: readonly GbpAttributeValue[], id: string) => values.find((v) => v.id === id);

  beforeAll(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    activeProvider = makeProvider();
  });

  it("sets, adds and removes only the chosen attributes and confirms by reading them back", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("happy");
    const before = await read(organizationId, resource);

    const actionId = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
      { kind: "multi", id: "attributes/pay_credit_card_types_accepted", choices: ["visa", "rupay"] },
      { kind: "remove", id: "attributes/wi_fi" },
    ]);
    expect((await statusOf(actionId)).status).toBe("AWAITING_APPROVAL");

    await approve(actionId);
    await apply(actionId);

    expect((await statusOf(actionId)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
    expect(byId(after, "attributes/pay_credit_card_types_accepted")?.choices).toEqual(["visa", "rupay"]);
    expect(byId(after, "attributes/wi_fi")).toBeUndefined();
    // An attribute that was not in the change is exactly as it was.
    expect(byId(after, "attributes/pay_mobile_nfc")).toEqual(byId(before, "attributes/pay_mobile_nfc"));
  });

  it("keeps an explicit 'no' on a multi-choice attribute when the owner changes another choice", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("unset");
    await activeProvider!.updateAttributes({ organizationId }, resource, {
      set: [
        {
          id: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          bool: null,
          choices: ["visa", "mastercard"],
          unsetChoices: ["rupay"],
          uris: [],
        },
      ],
      unset: [],
    });

    const actionId = await proposed(businessId, [
      { kind: "multi", id: "attributes/pay_credit_card_types_accepted", choices: ["visa"] },
    ]);
    await approve(actionId);
    await apply(actionId);

    expect((await statusOf(actionId)).status).toBe("VERIFIED");
    const cards = byId(await read(organizationId, resource), "attributes/pay_credit_card_types_accepted");
    expect(cards?.choices).toEqual(["visa"]);
    // Mastercard was switched off now, and the earlier "no RuPay" was not lost.
    expect([...(cards?.unsetChoices ?? [])].sort()).toEqual(["mastercard", "rupay"]);
  });

  it("builds a second save on top of the first, so two quick saves lose nothing", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("two-saves");

    const first = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    const second = await proposed(businessId, [
      { kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" },
    ]);
    // The newer proposal replaces the older one the owner never decided on...
    expect((await statusOf(first)).status).toBe("DISMISSED");
    // ...and carries both changes.
    await approve(second);
    await apply(second);

    expect((await statusOf(second)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
    expect(byId(after, "attributes/wi_fi")?.choices).toEqual(["paid_wi_fi"]);
  });

  it("when the first save was already approved, the newer approval still sends both", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("approved-first");

    const first = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    await approve(first);
    const second = await proposed(businessId, [
      { kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" },
    ]);
    // Approval time orders them; make sure the second is strictly later.
    await sleep(5);
    await approve(second);

    await apply(first); // the newest approval wins, so this one is not sent
    expect((await statusOf(first)).status).toBe("DISMISSED");
    await apply(second);

    expect((await statusOf(second)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
    expect(byId(after, "attributes/wi_fi")?.choices).toEqual(["paid_wi_fi"]);
  });

  it("sends a second save after the first has already landed, even when it overrides the first", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("landed-override");

    // Save and approve A; its job runs before the owner saves B.
    const first = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    await approve(first);
    // B is saved while A is still on its way: built on top of A, and B changes the same attribute back.
    const second = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: false },
      { kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" },
    ]);
    await apply(first);
    expect((await statusOf(first)).status).toBe("VERIFIED");

    // The owner approves B afterwards. Google now shows A's value, which B built on.
    await approve(second);
    await apply(second);

    expect((await statusOf(second)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(false);
    expect(byId(after, "attributes/wi_fi")?.choices).toEqual(["paid_wi_fi"]);
  });

  it("sends a second save after the first landed when the first was a removal", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("landed-removal");

    const first = await proposed(businessId, [{ kind: "remove", id: "attributes/wi_fi" }]);
    await approve(first);
    const second = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    await apply(first);
    await approve(second);
    await apply(second);

    expect((await statusOf(second)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wi_fi")).toBeUndefined();
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
  });

  it("refuses to overwrite an attribute that was changed on Google after the owner asked", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("stale");

    const actionId = await proposed(businessId, [{ kind: "bool", id: "attributes/pay_mobile_nfc", value: false }]);
    await approve(actionId);
    // Meanwhile the owner removes it on Google.
    await activeProvider!.updateAttributes({ organizationId }, resource, {
      set: [],
      unset: ["attributes/pay_mobile_nfc"],
    });
    await apply(actionId);

    const status = await statusOf(actionId);
    expect(status.status).toBe("FAILED");
    expect(status.lastError).toMatch(/changed since this was proposed/i);
    expect(byId(await read(organizationId, resource), "attributes/pay_mobile_nfc")).toBeUndefined();
  });

  it("still sends when only an attribute outside the change was edited on Google", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("other-edit");

    const actionId = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    await approve(actionId);
    await activeProvider!.updateAttributes({ organizationId }, resource, {
      set: [],
      unset: ["attributes/wi_fi"],
    });
    await apply(actionId);

    expect((await statusOf(actionId)).status).toBe("VERIFIED");
    const after = await read(organizationId, resource);
    expect(byId(after, "attributes/wheelchair_accessible_entrance")?.bool).toBe(true);
    // The owner's edit on Google (removing Wi-Fi) is left alone.
    expect(byId(after, "attributes/wi_fi")).toBeUndefined();
  });

  it("does not send a value that no longer fits the category's attributes", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("forged");
    const actionId = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    const { transitionAction } = await import("@/server/actions/store");
    const forged = JSON.stringify({
      set: [
        {
          id: "attributes/not_allowed_here",
          label: "Not allowed",
          valueType: "BOOL",
          bool: true,
          choices: [],
          unsetChoices: [],
          uris: [],
          choiceLabels: {},
        },
      ],
      unset: [],
    });
    await transitionAction(actionId, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "attributes", value: forged },
      approvedAt: new Date(),
    });
    await apply(actionId);

    const status = await statusOf(actionId);
    expect(status.status).toBe("FAILED");
    expect(status.lastError).toMatch(/no longer available/i);
    expect(byId(await read(organizationId, resource), "attributes/not_allowed_here")).toBeUndefined();
  });

  it("is not closed out by a Google check, because detection never owns attributes", async () => {
    const { businessId } = await seedBusiness("detect");
    const actionId = await proposed(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);

    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    await handleGbpDetect({ businessId });

    expect((await statusOf(actionId)).status).toBe("AWAITING_APPROVAL");
  });

  it("says so when the connection cannot update attributes, and creates nothing", async () => {
    activeProvider = makeProvider("unsupported");
    const { businessId } = await seedBusiness("unsupported");
    const result = await propose(businessId, [
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    ]);
    expect(result).toMatchObject({ ok: false });
    const { prisma } = await import("@/lib/prisma");
    expect(
      await prisma.action.count({ where: { businessId, recommendation: { key: "gbp.sync.attributes" } } })
    ).toBe(0);
  });
});
