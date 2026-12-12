import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import {
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";

/**
 * Watch or ignore a listing field (ADR 0028) through the real detect job: an
 * ignored field's change is still recorded, as already seen, so nothing alerts;
 * the snapshot moves on, so un-ignoring later shows nothing stale; and the
 * toggle only touches its own business and field. Google is the offline replica.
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

const run = `lw_${Date.now().toString(36)}`;
const COUNT = 8;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));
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

describeWithTestDatabase("watch or ignore a listing field (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const resource = listingName(seq);
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const fixture = LOCAL_LOCATIONS[0];
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            description: fixture.profile?.description ?? "Family salon",
            website: fixture.websiteUri,
            locations: {
              create: {
                city: "Pune",
                isPrimary: true,
                phone: "+919876543210",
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

  async function editOnGoogle(resource: string, patch: Parameters<GbpProvider["updateLocation"]>[2]) {
    await activeProvider!.updateLocation(owner, resource, patch);
  }

  async function changesOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.listingChange.findMany({
      where: { businessId },
      orderBy: { field: "asc" },
      select: { field: true, status: true },
    });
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

  it("an ignored field's change is recorded as seen and not counted; a watched one still opens", async () => {
    const { setFieldIgnored } = await import("@/server/guard/watch");
    const { countOpenOutsideChanges } = await import("@/server/guard/changes");
    const { businessId, resource } = await seedBusiness("ignore");
    await detect(businessId);
    await setFieldIgnored(businessId, "phone", true);

    await editOnGoogle(resource, { primaryPhone: "+91 70000 00000", websiteUri: "https://changed.example/" });
    await detect(businessId);

    expect(await changesOf(businessId)).toEqual([
      { field: "phone", status: "ACKNOWLEDGED" },
      { field: "website", status: "OPEN" },
    ]);
    expect((await countOpenOutsideChanges(businessId)).count).toBe(1);
  });

  it("the snapshot moves on while ignored, so watching again later shows nothing stale", async () => {
    const { setFieldIgnored } = await import("@/server/guard/watch");
    const { businessId, resource } = await seedBusiness("unignore");
    await detect(businessId);
    await setFieldIgnored(businessId, "phone", true);
    await editOnGoogle(resource, { primaryPhone: "+91 70000 00000" });
    await detect(businessId);

    await setFieldIgnored(businessId, "phone", false);
    await detect(businessId);

    // Still just the one seen record from while it was ignored; nothing new opened.
    expect(await changesOf(businessId)).toEqual([{ field: "phone", status: "ACKNOWLEDGED" }]);

    await editOnGoogle(resource, { primaryPhone: "+91 71111 11111" });
    await detect(businessId);
    expect((await changesOf(businessId)).filter((c) => c.status === "OPEN")).toEqual([
      { field: "phone", status: "OPEN" },
    ]);
  });

  it("ignoring marks only that field's open changes as seen, only for that business", async () => {
    const { setFieldIgnored, loadIgnoredFields } = await import("@/server/guard/watch");
    const a = await seedBusiness("a");
    const b = await seedBusiness("b");
    for (const side of [a, b]) {
      await detect(side.businessId);
      await editOnGoogle(side.resource, {
        primaryPhone: "+91 70000 00000",
        websiteUri: "https://changed.example/",
      });
      await detect(side.businessId);
    }

    await setFieldIgnored(a.businessId, "phone", true);

    expect(await changesOf(a.businessId)).toEqual([
      { field: "phone", status: "ACKNOWLEDGED" },
      { field: "website", status: "OPEN" },
    ]);
    expect(await changesOf(b.businessId)).toEqual([
      { field: "phone", status: "OPEN" },
      { field: "website", status: "OPEN" },
    ]);
    expect(await loadIgnoredFields(a.businessId)).toEqual(["phone"]);
    expect(await loadIgnoredFields(b.businessId)).toEqual([]);
  });

  it("keeps several ignored fields, and watching one again leaves the others ignored", async () => {
    const { setFieldIgnored, loadIgnoredFields } = await import("@/server/guard/watch");
    const { businessId } = await seedBusiness("many");

    await setFieldIgnored(businessId, "phone", true);
    await setFieldIgnored(businessId, "hours", true);
    await setFieldIgnored(businessId, "phone", true);
    expect((await loadIgnoredFields(businessId)).sort()).toEqual(["hours", "phone"]);

    await setFieldIgnored(businessId, "phone", false);
    expect(await loadIgnoredFields(businessId)).toEqual(["hours"]);
  });

  it("drops stored names that are not watched fields", async () => {
    const { ignoredFieldsFrom } = await import("@/server/guard/watch");
    expect(ignoredFieldsFrom(["phone", "retired_field", "services"])).toEqual(["phone", "services"]);
    expect(ignoredFieldsFrom(null)).toEqual([]);
  });
});
