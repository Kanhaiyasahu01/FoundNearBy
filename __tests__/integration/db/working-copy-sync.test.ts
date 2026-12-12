import { randomBytes } from "node:crypto";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import {
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";

/**
 * The working copy follows Google (ADR 0031) through the real detect job: the first sync
 * replaces the copy with what Google shows, an edit made on Google flows into the copy and
 * is recorded once, nothing pushes the old value back, the owner's category label is left
 * alone, and a service only the owner has is kept (and still proposed). Google is the
 * offline copy of its API used by tests.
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

const run = `ws_${Date.now().toString(36)}`;
const COUNT = 8;
const listingName = (n: number) => `locations/${run}_${n}`;
const FIXTURE = LOCAL_LOCATIONS[0];
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({ ...FIXTURE, name: listingName(n) }));
const owner = { organizationId: "x" };

function makeProvider() {
  const replica = createLocalReplicaFetch({ locations: LISTINGS });
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
      return new Response(JSON.stringify({ access_token: "access-1" }), { status: 200 });
    }
    return replica(input, { ...init, headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` } });
  };
  return new OAuthGbpProvider(SANDBOX_OAUTH_IDENTITY, {
    backend,
    store: memoryTokenStore("refresh-1"),
    fetchImpl,
  });
}

describeWithTestDatabase("the working copy follows Google (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  /** A business whose copy DIFFERS from Google everywhere, like one onboarded by hand. */
  async function seedBusiness(label: string, services: string[] = ["Beard oil"]) {
    const resource = listingName(seq);
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: "Old name",
            category: "Pharmacy",
            type: "STOREFRONT",
            description: "Old description.",
            website: "https://old.example",
            services: { create: services.map((name, sortOrder) => ({ name, sortOrder })) },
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
    return { businessId: org.businesses[0].id, resource };
  }

  async function detect(businessId: string) {
    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    await handleGbpDetect({ businessId });
  }

  async function copyOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    const business = await prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: {
        name: true,
        category: true,
        description: true,
        website: true,
        services: { orderBy: { sortOrder: "asc" }, select: { name: true } },
        locations: { select: { phone: true, city: true, state: true, postalCode: true, regularHours: true } },
      },
    });
    return { ...business, location: business.locations[0] };
  }

  async function waitingActions(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.action.findMany({
      where: { businessId, status: "AWAITING_APPROVAL", type: "GBP_PROFILE_UPDATE" },
      select: { payload: true },
    });
    return rows.map((r) => (r.payload as { field: string }).field).sort();
  }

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

  it("the first sync replaces the copy with what Google shows and proposes nothing to push back", async () => {
    const { businessId } = await seedBusiness("first");

    await detect(businessId);

    const copy = await copyOf(businessId);
    expect(copy.name).toBe(FIXTURE.title);
    expect(copy.description).toBe(FIXTURE.profile?.description);
    expect(copy.website).toBe(FIXTURE.websiteUri);
    // Google's formatted "+91 98765 43210" is stored in the normalised form.
    expect(copy.location.phone).toBe("+919876543210");
    expect(copy.location).toMatchObject({ city: "Pune", state: "Maharashtra", postalCode: "411001" });
    const proposed = await waitingActions(businessId);
    for (const field of ["description", "website", "phone", "hours"]) {
      expect(proposed).not.toContain(field);
    }
  });

  it("an edit made on Google flows into the copy, is recorded once, and is never pushed back", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("edit");
    await detect(businessId);

    await activeProvider!.updateLocation(owner, resource, {
      primaryPhone: "+91 70000 00000",
      websiteUri: "https://changed.example/",
      description: "Rewritten on Google by the owner.",
    });
    await detect(businessId);
    await detect(businessId);

    const copy = await copyOf(businessId);
    expect(copy.location.phone).toBe("+917000000000");
    expect(copy.website).toBe("https://changed.example/");
    expect(copy.description).toBe("Rewritten on Google by the owner.");

    const changes = await prisma.listingChange.findMany({
      where: { businessId },
      select: { field: true, source: true },
      orderBy: { field: "asc" },
    });
    expect(changes).toEqual([
      { field: "description", source: "OUTSIDE" },
      { field: "phone", source: "OUTSIDE" },
      { field: "website", source: "OUTSIDE" },
    ]);
    // The old stored value is never proposed back to Google.
    const proposed = await waitingActions(businessId);
    for (const field of ["description", "website", "phone"]) {
      expect(proposed).not.toContain(field);
    }
  });

  it("leaves the owner's category label alone, so the healthcare guardrail pack still applies", async () => {
    const { guardrailPackFor } = await import("@/server/guardrails/packs");
    const { businessId } = await seedBusiness("category");
    const packBefore = guardrailPackFor("Pharmacy");

    await detect(businessId);

    const copy = await copyOf(businessId);
    expect(copy.category).toBe("Pharmacy");
    expect(guardrailPackFor(copy.category)).toEqual(packBefore);
  });

  it("adds Google's services, keeps a service only the owner has, and still proposes that one", async () => {
    const { businessId } = await seedBusiness("services", ["Beard oil"]);

    await detect(businessId);

    const names = (await copyOf(businessId)).services.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Beard oil", "Haircut", "Hair spa", "Beard trim"]));
    expect(await waitingActions(businessId)).toContain("services");
  });
});
