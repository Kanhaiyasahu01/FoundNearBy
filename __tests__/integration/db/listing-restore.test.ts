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
 * Putting an outside change back (ADR 0028): categories become an approval action
 * that undoes only that change; services are copied into the owner's profile so
 * detection proposes the Google add. Everything but Google is real; Google is the
 * offline replica.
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

const run = `lr_${Date.now().toString(36)}`;
const COUNT = 10;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };
const owner = { organizationId: "x" };

const PRIMARY = "categories/gcid:hair_salon";
const BEAUTY = "categories/gcid:beauty_salon";
const SPA = "categories/gcid:spa";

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
    {
      id: "sandbox",
      displayName: "Test (categories)",
      isSandbox: true,
      capabilities: { ...SANDBOX_CAPABILITIES, categories: "supported" },
    },
    { backend, store: memoryTokenStore("refresh-1"), fetchImpl }
  );
}

describeWithTestDatabase("put an outside change back (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  async function seedBusiness(label: string, services: string[] = []) {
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
            services: { create: services.map((name, sortOrder) => ({ name, sortOrder })) },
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

  /** The owner edits the categories directly on Google. */
  async function editCategories(resource: string, primaryId: string, additionalIds: string[]) {
    await activeProvider!.updateLocation(owner, resource, { categories: { primaryId, additionalIds } });
  }

  async function googleAdditional(resource: string) {
    const listing = (await activeProvider!.listLocations(owner)).find((l) => l.resourceName === resource)!;
    return listing.categories.additional.map((c) => c.id).sort();
  }

  async function categoryChanges(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.listingChange.findMany({
      where: { businessId, field: "categories" },
      orderBy: { detectedAt: "asc" },
      select: { id: true, source: true, status: true, beforeData: true, afterData: true },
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

  it("puts a removed category back through approval, and the next check calls it FoundNearBy's own", async () => {
    const { restoreCategoriesChange } = await import("@/server/guard/restore");
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { transitionAction } = await import("@/server/actions/store");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("back");
    await detect(businessId);
    await editCategories(resource, PRIMARY, []);
    await detect(businessId);
    const [change] = await categoryChanges(businessId);
    expect(change).toMatchObject({ source: "OUTSIDE", status: "OPEN" });

    const result = await restoreCategoriesChange(businessId, change.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const action = await prisma.action.findUniqueOrThrow({
      where: { id: result.actionId },
      select: { status: true, payload: true },
    });
    expect(action.status).toBe("AWAITING_APPROVAL");
    const payload = action.payload as { field: string; value: string };
    expect(payload.field).toBe("categories");
    expect(JSON.parse(payload.value)).toMatchObject({
      primary: { id: PRIMARY },
      additional: [{ id: BEAUTY }],
    });
    // Nothing is sent before the owner approves.
    expect(await googleAdditional(resource)).toEqual([]);

    await transitionAction(result.actionId, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "categories", value: payload.value },
      approvedAt: new Date(),
    });
    await handleGbpApply({ actionId: result.actionId }, ctx);
    expect((await prisma.action.findUniqueOrThrow({ where: { id: result.actionId } })).status).toBe("VERIFIED");
    expect(await googleAdditional(resource)).toEqual([BEAUTY]);

    await detect(businessId);
    const after = await categoryChanges(businessId);
    expect(after).toHaveLength(2);
    expect(after[0].status).toBe("ACKNOWLEDGED");
    expect(after[1].source).toBe("FOUNDNEARBY");
  });

  it("keeps a category added on Google later: it undoes only that change", async () => {
    const { restoreCategoriesChange } = await import("@/server/guard/restore");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("later");
    await detect(businessId);
    await editCategories(resource, PRIMARY, []);
    await detect(businessId);
    const [change] = await categoryChanges(businessId);
    await editCategories(resource, PRIMARY, [SPA]); // a later outside edit

    const result = await restoreCategoriesChange(businessId, change.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const action = await prisma.action.findUniqueOrThrow({ where: { id: result.actionId }, select: { payload: true } });
    const value = JSON.parse((action.payload as { value: string }).value) as {
      additional: { id: string }[];
    };
    expect(value.additional.map((c) => c.id).sort()).toEqual([BEAUTY, SPA]);
  });

  it("refuses a main-category change, and says there is nothing to do when it is already back", async () => {
    const { restoreCategoriesChange } = await import("@/server/guard/restore");
    const main = await seedBusiness("main");
    await detect(main.businessId);
    await editCategories(main.resource, SPA, [BEAUTY]);
    await detect(main.businessId);
    const [mainChange] = await categoryChanges(main.businessId);
    const refused = await restoreCategoriesChange(main.businessId, mainChange.id);
    expect(refused).toEqual({ ok: false, error: expect.stringContaining("main category") });

    const back = await seedBusiness("already");
    await detect(back.businessId);
    await editCategories(back.resource, PRIMARY, []);
    await detect(back.businessId);
    const [change] = await categoryChanges(back.businessId);
    await editCategories(back.resource, PRIMARY, [BEAUTY]); // the owner put it back on Google
    const already = await restoreCategoriesChange(back.businessId, change.id);
    expect(already).toEqual({ ok: false, error: expect.stringContaining("already back") });
  });

  it("does not find another business's change, and offers nothing for a change recorded without its old value", async () => {
    const { restoreCategoriesChange } = await import("@/server/guard/restore");
    const { listListingChanges } = await import("@/server/guard/changes");
    const { prisma } = await import("@/lib/prisma");
    const a = await seedBusiness("mine");
    const b = await seedBusiness("theirs");
    await detect(a.businessId);
    await editCategories(a.resource, PRIMARY, []);
    await detect(a.businessId);
    const [change] = await categoryChanges(a.businessId);

    expect(await restoreCategoriesChange(b.businessId, change.id)).toEqual({
      ok: false,
      error: expect.any(String),
    });
    expect(await prisma.action.count({ where: { businessId: b.businessId } })).toBe(0);

    // A row recorded before old values were stored: no data, no restore.
    const old = await prisma.listingChange.create({
      data: {
        businessId: b.businessId,
        externalId: `sandbox:${b.resource}`,
        field: "categories",
        before: "Main: Hair salon; Also: Beauty salon",
        after: "Main: Hair salon",
        source: "OUTSIDE",
        idempotencyKey: `${run}:old`,
      },
      select: { id: true },
    });
    expect(await restoreCategoriesChange(b.businessId, old.id)).toEqual({
      ok: false,
      error: expect.any(String),
    });
    const listed = await listListingChanges(b.businessId);
    expect(listed.find((c) => c.id === old.id)?.canRestore).toBe(false);
    const mine = await listListingChanges(a.businessId);
    expect(mine.find((c) => c.id === change.id)?.canRestore).toBe(true);
  });

  it("adds removed services back to the profile, skipping names already there in any case", async () => {
    const { addBackServices } = await import("@/server/guard/restore");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("svc", ["Haircut", "hair SPA"]);
    const change = await prisma.listingChange.create({
      data: {
        businessId,
        externalId: `sandbox:${resource}`,
        field: "services",
        before: "Haircut, Hair spa, Beard trim, Facial",
        after: "Haircut",
        beforeData: ["Haircut", "Hair spa", "Beard trim", "Facial"],
        afterData: ["Haircut"],
        source: "OUTSIDE",
        idempotencyKey: `${run}:svc`,
      },
      select: { id: true },
    });

    const result = await addBackServices(businessId, change.id);

    expect(result).toEqual({ ok: true, added: 2, alreadyInProfile: 1, skipped: 0 });
    const services = await prisma.service.findMany({
      where: { businessId },
      orderBy: { sortOrder: "asc" },
      select: { name: true },
    });
    expect(services.map((s) => s.name)).toEqual(["Haircut", "hair SPA", "Beard trim", "Facial"]);
    expect(
      (await prisma.listingChange.findUniqueOrThrow({ where: { id: change.id } })).status
    ).toBe("ACKNOWLEDGED");

    // Doing it again adds nothing new.
    expect(await addBackServices(businessId, change.id)).toEqual({
      ok: true,
      added: 0,
      alreadyInProfile: 3,
      skipped: 0,
    });
  });

  it("another business cannot add back a services change", async () => {
    const { addBackServices } = await import("@/server/guard/restore");
    const { prisma } = await import("@/lib/prisma");
    const a = await seedBusiness("svc-a", ["Haircut"]);
    const b = await seedBusiness("svc-b", ["Haircut"]);
    const change = await prisma.listingChange.create({
      data: {
        businessId: a.businessId,
        externalId: `sandbox:${a.resource}`,
        field: "services",
        before: "Haircut, Facial",
        after: "Haircut",
        beforeData: ["Haircut", "Facial"],
        afterData: ["Haircut"],
        source: "OUTSIDE",
        idempotencyKey: `${run}:svc-x`,
      },
      select: { id: true },
    });

    expect(await addBackServices(b.businessId, change.id)).toEqual({ ok: false, error: expect.any(String) });
    expect(await prisma.service.count({ where: { businessId: b.businessId } })).toBe(1);
  });
});
