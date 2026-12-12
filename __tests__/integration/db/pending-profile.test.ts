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
 * The Business page's "Ready to send to Google" list (ADR 0027): after the
 * owner edits their profile, detection proposes the difference, the list shows
 * it, and the owner's one tap sends exactly the saved value. Everything but
 * Google is real; Google is the offline replica.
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

const run = `pp_${Date.now().toString(36)}`;
const COUNT = 8;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));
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
  return new OAuthGbpProvider(SANDBOX_OAUTH_IDENTITY, {
    backend,
    store: memoryTokenStore("refresh-1"),
    fetchImpl,
  });
}

describeWithTestDatabase("pending profile changes (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  /** A business whose phone and description differ from the replica's listing. */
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
            category: "Salon",
            type: "STOREFRONT",
            description: "Our brand new description",
            website: "https://sharmahairstudio.example",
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

  // After ADR 0031 detect refreshes the copy from Google instead of proposing pushes, so the
  // owner's waiting change is created from the copy directly.
  async function detect(businessId: string) {
    await proposeFromCopy(businessId);
  }

  async function pending(businessId: string) {
    const { listPendingProfileChanges } = await import("@/server/actions/pending-profile");
    return listPendingProfileChanges(businessId);
  }

  /** What the "Send to Google" button does: approve the listed value as it is. */
  async function sendOneTap(change: { id: string; field: string; value: string }) {
    const { transitionAction } = await import("@/server/actions/store");
    await transitionAction(change.id, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: change.field, value: change.value },
      approvedAt: new Date(),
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

  it("lists the owner's edits with what Google has now, and nothing from another business", async () => {
    const mine = await seedBusiness("mine");
    const other = await seedBusiness("other");

    await detect(mine.businessId);
    await detect(other.businessId);

    const list = await pending(mine.businessId);
    expect(list.map((c) => c.field).sort()).toEqual(["description", "phone"]);
    const phone = list.find((c) => c.field === "phone")!;
    expect(phone.value).toBe("+919000000000");
    expect(phone.current).toBe("+91 98765 43210");

    const theirs = await pending(other.businessId);
    expect(theirs).toHaveLength(2);
    const mineIds = new Set(list.map((c) => c.id));
    expect(theirs.some((c) => mineIds.has(c.id))).toBe(false);
  });

  it("one tap sends exactly the saved value, and the change leaves the list", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("tap");
    await detect(businessId);
    const phone = (await pending(businessId)).find((c) => c.field === "phone")!;

    await sendOneTap(phone);
    await handleGbpApply({ actionId: phone.id }, ctx);

    const done = await prisma.action.findUniqueOrThrow({
      where: { id: phone.id },
      select: { status: true },
    });
    expect(done.status).toBe("VERIFIED");
    const listing = (await activeProvider!.listLocations({ organizationId: "x" })).find(
      (l) => l.resourceName === resource
    );
    expect(listing?.primaryPhone).toBe("+919000000000");
    // The description was not tapped, so it is still waiting and still unsent.
    const left = await pending(businessId);
    expect(left.map((c) => c.field)).toEqual(["description"]);
    expect(listing?.description).not.toBe("Our brand new description");
  });

  it("'Not now' keeps a change out of the list, and it is not proposed again", async () => {
    const { transitionAction } = await import("@/server/actions/store");
    const { businessId } = await seedBusiness("dismiss");
    await detect(businessId);
    const description = (await pending(businessId)).find((c) => c.field === "description")!;

    await transitionAction(description.id, "AWAITING_APPROVAL", "DISMISSED");
    await detect(businessId);

    expect((await pending(businessId)).map((c) => c.field)).toEqual(["phone"]);
  });

  it("lists only profile changes that are waiting, not replies or finished work", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("filter");
    await detect(businessId);
    const recommendation = await prisma.recommendation.create({
      data: {
        businessId,
        key: `${run}-reply`,
        title: "t",
        detail: "d",
        severity: "LOW",
        evidenceLevel: "CANONICAL",
      },
      select: { id: true },
    });
    await prisma.action.create({
      data: {
        businessId,
        recommendationId: recommendation.id,
        type: "GBP_REVIEW_REPLY",
        channel: "GOOGLE_BUSINESS_PROFILE",
        idempotencyKey: `${run}-reply-action`,
        externalRef: `sandbox:${resource}`,
        payload: { field: "phone", value: "x", current: null },
      },
    });

    const list = await pending(businessId);

    expect(list.map((c) => c.field).sort()).toEqual(["description", "phone"]);
  });
});
