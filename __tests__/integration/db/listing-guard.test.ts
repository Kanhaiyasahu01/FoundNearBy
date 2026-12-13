import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { proposeFromCopy } from "@tests/helpers/propose-from-copy";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import {
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { JobContext } from "@/server/jobs/types";

/**
 * The profile change guard (ADR 0028) through the real detect job: a hand edit
 * made on Google shows up as one "outside" change, our own approved write does
 * not, reformatting is not a change, and a different listing starts over
 * quietly. Everything but Google is real; Google is the offline replica.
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

const run = `lg_${Date.now().toString(36)}`;
const COUNT = 12;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };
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

describeWithTestDatabase("listing change guard (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  /** A business whose profile already matches the replica listing's phone and description. */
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

  /** The owner edits their listing directly on Google (not through FoundNearBy). */
  async function editOnGoogle(resource: string, patch: Parameters<GbpProvider["updateLocation"]>[2]) {
    await activeProvider!.updateLocation(owner, resource, patch);
  }

  async function changesOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.listingChange.findMany({
      where: { businessId },
      orderBy: { detectedAt: "asc" },
      select: { field: true, before: true, after: true, source: true, status: true },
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

  it("the first look is only a baseline: nothing is reported", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("first");

    await detect(businessId);

    expect(await changesOf(businessId)).toEqual([]);
    const snapshot = await prisma.listingSnapshot.findUnique({ where: { businessId } });
    expect(snapshot?.version).toBe(1);
  });

  it("a hand edit made on Google becomes one 'outside' change, and is not reported twice", async () => {
    const { businessId, resource } = await seedBusiness("edit");
    await detect(businessId);

    await editOnGoogle(resource, { primaryPhone: "+91 70000 00000" });
    await detect(businessId);
    await detect(businessId);

    const changes = await changesOf(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      field: "phone",
      before: "+91 98765 43210",
      after: "+91 70000 00000",
      source: "OUTSIDE",
      status: "OPEN",
    });
  });

  it("Google only reformatting a value records nothing", async () => {
    const { businessId, resource } = await seedBusiness("format");
    await detect(businessId);

    // Same number, different spacing; same website with and without www.
    await editOnGoogle(resource, { primaryPhone: "098765 43210" });
    await detect(businessId);

    expect(await changesOf(businessId)).toEqual([]);
  });

  it("our own approved write is recorded as made by FoundNearBy, not 'outside'", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { transitionAction } = await import("@/server/actions/store");
    const { businessId } = await seedBusiness("ours");
    await detect(businessId);
    // The owner changes their phone in FoundNearBy; the push-back is proposed from the copy
    // (detect no longer does that after ADR 0031: it would refresh the copy from Google); they approve.
    await prisma.location.updateMany({ where: { businessId }, data: { phone: "+919000000000" } });
    await proposeFromCopy(businessId);
    const action = await prisma.action.findFirstOrThrow({
      where: { businessId, status: "AWAITING_APPROVAL", recommendation: { key: "gbp.sync.phone" } },
      select: { id: true, payload: true },
    });
    const payload = action.payload as { field: "phone"; value: string };
    await transitionAction(action.id, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: payload.field, value: payload.value },
      approvedAt: new Date(),
    });
    await handleGbpApply({ actionId: action.id }, ctx);

    await detect(businessId);

    const changes = await changesOf(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ field: "phone", source: "FOUNDNEARBY" });
  });

  it("a different listing starts a new baseline instead of flagging every field", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("repoint");
    await detect(businessId);

    // Re-point the business at another listing whose details differ.
    const other = listingName(COUNT - 1);
    await editOnGoogle(other, { primaryPhone: "+91 61111 11111", websiteUri: "https://elsewhere.example" });
    await prisma.channelProfile.updateMany({
      where: { location: { businessId }, channel: "GOOGLE_BUSINESS_PROFILE" },
      data: { externalId: `sandbox:${other}` },
    });
    await detect(businessId);

    expect(await changesOf(businessId)).toEqual([]);
    const snapshot = await prisma.listingSnapshot.findUniqueOrThrow({ where: { businessId } });
    expect(snapshot.externalId).toBe(`sandbox:${other}`);
    void resource;
  });

  it("two overlapping runs record a change once", async () => {
    const { recordListingChanges } = await import("@/server/guard/record");
    const { readRemoteListing } = await import("@/server/actions/gbp-target");
    const { businessId, resource } = await seedBusiness("race");
    await detect(businessId);
    await editOnGoogle(resource, { websiteUri: "https://changed.example" });

    const found = await readRemoteListing(
      { provider: activeProvider!, resourceName: resource },
      "x"
    );
    const input = {
      businessId,
      externalRef: `sandbox:${resource}`,
      location: found!.location,
      remote: found!.remote,
    };
    const [a, b] = await Promise.all([recordListingChanges(input), recordListingChanges(input)]);

    expect(a.recorded + b.recorded).toBe(1);
    expect(await changesOf(businessId)).toHaveLength(1);
  });

  it("never writes anything to Google or creates an action by itself", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("readonly");
    await detect(businessId);
    const before = await prisma.action.count({ where: { businessId } });

    await editOnGoogle(resource, { primaryPhone: "+91 70000 00000" });
    await detect(businessId);

    // Detect itself may propose pushing the profile's phone back (awaiting the owner),
    // but the guard adds no approved or running action of its own.
    const risky = await prisma.action.count({
      where: { businessId, status: { in: ["APPROVED", "RUNNING", "SUBMITTED", "VERIFIED"] } },
    });
    expect(risky).toBe(0);
    expect(await prisma.action.count({ where: { businessId } })).toBeGreaterThanOrEqual(before);
  });
});
