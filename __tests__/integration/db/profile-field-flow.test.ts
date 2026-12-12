import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import { readSandboxOAuthConfig } from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { JobContext } from "@/server/jobs/types";

/**
 * Phone, website and opening hours changed in the app (ADR 0042), through the real approval flow: the owner's entry
 * becomes ONE awaiting action built from a fresh Google read, the daily check does not close it, a newer entry
 * replaces it, and approve, apply and read back reach VERIFIED. Everything but Google is real; Google is the offline
 * replica.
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

// Its own prefix: two files that start in the same millisecond must not build the same listing ids.
const run = `pff_${Date.now().toString(36)}`;
const COUNT = 8;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({ ...LOCAL_LOCATIONS[3], name: listingName(n) }));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };

function makeProvider() {
  const replica = createLocalReplicaFetch({ locations: LISTINGS });
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
      return new Response(JSON.stringify({ access_token: "access-1" }), { status: 200 });
    }
    return replica(input, { ...init, headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` } });
  };
  return new OAuthGbpProvider(
    { id: "sandbox", displayName: "Test", isSandbox: true, capabilities: SANDBOX_CAPABILITIES },
    { backend, store: memoryTokenStore("refresh-1"), fetchImpl }
  );
}

const hoursJson = (open: number, close: number) =>
  JSON.stringify({
    periods: [{ openDay: "MONDAY", closeDay: "MONDAY", openTime: { hours: open, minutes: 0 }, closeTime: { hours: close, minutes: 0 } }],
  });

describeWithTestDatabase("phone, website and hours in the app (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];
  const businessIds: string[] = [];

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
                phone: "+919876543212",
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
    businessIds.push(org.businesses[0].id);
    return { organizationId: org.id, businessId: org.businesses[0].id, resource };
  }

  async function propose(businessId: string, field: "phone" | "website" | "hours", raw: string) {
    const { proposeProfileField } = await import("@/server/actions/profile-field-proposal");
    return proposeProfileField(businessId, field, raw);
  }

  async function proposed(businessId: string, field: "phone" | "website" | "hours", raw: string) {
    const result = await propose(businessId, field, raw);
    if (!result.ok) throw new Error(result.error);
    return result.actionId;
  }

  async function rowOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { payload: true, status: true, lastError: true } });
  }

  /** What the Approve button does for these fields: approve exactly the stored proposal. */
  async function approve(actionId: string) {
    const { transitionAction } = await import("@/server/actions/store");
    const { field, value } = (await rowOf(actionId)).payload as { field: string; value: string };
    await transitionAction(actionId, "AWAITING_APPROVAL", "APPROVED", { approvedPayload: { field, value }, approvedAt: new Date() });
  }

  async function apply(actionId: string) {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    await handleGbpApply({ actionId }, ctx);
  }

  const listing = async (organizationId: string, resource: string) =>
    (await activeProvider!.listLocations({ organizationId })).find((l) => l.resourceName.endsWith(resource.replace("locations/", "")))!;

  beforeAll(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    const { prisma } = await import("@/lib/prisma");
    // The apply and read-back jobs name the business only in their payload, so remove any left by business.
    await prisma.job.deleteMany({ where: { OR: businessIds.map((id) => ({ payload: { path: ["businessId"], equals: id } })) } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    activeProvider = makeProvider();
  });

  it("builds ONE awaiting action from a fresh Google read, then sends and confirms a new phone", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("phone");

    const actionId = await proposed(businessId, "phone", "90000 11111");
    const row = await rowOf(actionId);
    expect(row.status).toBe("AWAITING_APPROVAL");
    // "current" is what Google shows now (the listing's number), not a stored copy.
    expect(row.payload).toMatchObject({ field: "phone", value: "+919000011111", current: "+91 98765 43212" });

    await approve(actionId);
    await apply(actionId);

    expect((await rowOf(actionId)).status).toBe("VERIFIED");
    expect((await listing(organizationId, resource)).primaryPhone).toContain("9000011111".slice(0, 5));
  });

  it("sends and confirms new opening hours", async () => {
    const { organizationId, businessId, resource } = await seedBusiness("hours");

    const actionId = await proposed(businessId, "hours", hoursJson(10, 20));
    expect((await rowOf(actionId)).status).toBe("AWAITING_APPROVAL");
    await approve(actionId);
    await apply(actionId);

    expect(await rowOf(actionId)).toMatchObject({ status: "VERIFIED", lastError: null });
    const hours = (await listing(organizationId, resource)).regularHours;
    expect(hours?.periods[0]).toMatchObject({ openDay: "MONDAY", openTime: { hours: 10 }, closeTime: { hours: 20 } });
  });

  it("is not closed by the daily check, which proposes nothing for these fields", async () => {
    const { businessId } = await seedBusiness("detect");
    const actionId = await proposed(businessId, "website", "new-site.example");

    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    await handleGbpDetect({ businessId });

    expect((await rowOf(actionId)).status).toBe("AWAITING_APPROVAL");
  });

  it("replaces an older entry the owner never sent with the newer one", async () => {
    const { businessId } = await seedBusiness("replace");
    const first = await proposed(businessId, "phone", "90000 11111");
    const second = await proposed(businessId, "phone", "90000 22222");

    expect((await rowOf(first)).status).toBe("DISMISSED");
    expect((await rowOf(second)).status).toBe("AWAITING_APPROVAL");
  });

  it("refuses a value Google already shows and creates nothing", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("noop");

    const result = await propose(businessId, "phone", "+91 98765 43212");
    expect(result).toEqual({ ok: false, error: "Google already shows that phone number." });
    expect(await prisma.action.count({ where: { businessId } })).toBe(0);
  });

  it("refuses an entry that is not a phone number, and a business with no Google profile", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("bad");
    expect(await propose(businessId, "phone", "12")).toMatchObject({ ok: false });
    expect(await prisma.action.count({ where: { businessId } })).toBe(0);

    const org = await prisma.organization.create({
      data: { name: `${run}-none`, businesses: { create: { name: `${run}-none`, category: "Dentist", type: "STOREFRONT" } } },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    expect(await propose(org.businesses[0].id, "phone", "90000 11111")).toEqual({ ok: false, error: "Connect your Google profile first." });
  });
});
