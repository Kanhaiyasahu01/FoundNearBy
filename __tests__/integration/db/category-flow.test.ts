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
 * Categories through the real approval flow (ADR 0025): propose, approve, apply,
 * read-back, plus the refusals that protect the owner's listing. Everything but
 * Google is real (Prisma, jobs, state machine, REST client); Google is the
 * offline replica, which enforces "whole category block only" like real Google.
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

const run = `cf_${Date.now().toString(36)}`;
const COUNT = 8;
const listingName = (n: number) => `locations/${run}_${n}`;
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };

/** A test-backend identity that, unlike the hosted sandbox, supports categories. */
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

describeWithTestDatabase("categories approval flow (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];
  const owner = { organizationId: "x" };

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
            // With a description, detection never calls the AI drafting service.
            description: "Family-run salon.",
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

  /** What the "add a category" button does, minus the web request. */
  async function propose(
    businessId: string,
    resource: string,
    change: Parameters<typeof import("@/server/actions/category-change").buildCategoryProposal>[1]
  ) {
    const { buildCategoryProposal } = await import("@/server/actions/category-change");
    const { serializeCategoryValue } = await import("@/server/actions/payload");
    const { saveSuggestions, suggestionIdempotencyKey } = await import("@/server/actions/store");
    const { prisma } = await import("@/lib/prisma");
    const listing = (await activeProvider!.listLocations(owner)).find(
      (l) => l.resourceName === resource
    )!;
    const proposal = buildCategoryProposal(listing.categories, change);
    if (!proposal.ok) throw new Error(proposal.error);
    const suggestion = {
      field: "categories" as const,
      value: serializeCategoryValue(proposal.value),
      current: serializeCategoryValue(proposal.current),
      title: "Update categories on Google",
      detail: "test",
      severity: "LOW" as const,
    };
    const externalRef = `sandbox:${resource}`;
    await saveSuggestions({ businessId, externalRef, checkedFields: [], suggestions: [suggestion] });
    const action = await prisma.action.findUniqueOrThrow({
      where: { idempotencyKey: suggestionIdempotencyKey(businessId, externalRef, suggestion) },
      select: { id: true },
    });
    return { actionId: action.id, value: suggestion.value };
  }

  async function approve(actionId: string, value: string) {
    const { transitionAction } = await import("@/server/actions/store");
    await transitionAction(actionId, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "categories", value },
      approvedAt: new Date(),
    });
  }

  async function statusOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, lastError: true },
    });
  }

  async function additionalIds(resource: string) {
    const listing = (await activeProvider!.listLocations(owner)).find(
      (l) => l.resourceName === resource
    )!;
    return listing.categories.additional.map((c) => c.id).sort();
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

  it("adds an extra category: propose, approve, apply, read back, keeping the primary", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("happy");
    activeProvider = makeProvider();

    const { actionId, value } = await propose(businessId, resource, {
      kind: "add",
      id: "categories/gcid:spa",
      name: "Spa",
    });
    await approve(actionId, value);
    await handleGbpApply({ actionId }, ctx);

    expect((await statusOf(actionId)).status).toBe("VERIFIED");
    expect(await additionalIds(resource)).toEqual([
      "categories/gcid:beauty_salon",
      "categories/gcid:spa",
    ]);
    const listing = (await activeProvider.listLocations(owner)).find((l) => l.resourceName === resource);
    expect(listing?.categories.primary?.id).toBe("categories/gcid:hair_salon");
  });

  it("removes an extra category", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("remove");
    activeProvider = makeProvider();

    const { actionId, value } = await propose(businessId, resource, {
      kind: "remove",
      id: "categories/gcid:beauty_salon",
    });
    await approve(actionId, value);
    await handleGbpApply({ actionId }, ctx);

    expect((await statusOf(actionId)).status).toBe("VERIFIED");
    expect(await additionalIds(resource)).toEqual([]);
  });

  it("refuses to overwrite categories the owner changed on Google after the proposal", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("stale");
    activeProvider = makeProvider();

    const { actionId, value } = await propose(businessId, resource, {
      kind: "add",
      id: "categories/gcid:spa",
      name: "Spa",
    });
    // The owner edits their listing directly on Google while the request waits.
    await activeProvider.updateLocation(owner, resource, {
      categories: {
        primaryId: "categories/gcid:hair_salon",
        additionalIds: ["categories/gcid:barber_shop"],
      },
    });
    await approve(actionId, value);
    await handleGbpApply({ actionId }, ctx);

    const done = await statusOf(actionId);
    expect(done.status).toBe("FAILED");
    expect(done.lastError).toMatch(/changed since/i);
    // Their edit survived: nothing was sent.
    expect(await additionalIds(resource)).toEqual(["categories/gcid:barber_shop"]);
  });

  it("never changes the main category, even if an approved value tries to", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("primary");
    activeProvider = makeProvider();

    const { actionId } = await propose(businessId, resource, {
      kind: "add",
      id: "categories/gcid:spa",
      name: "Spa",
    });
    const forged = JSON.stringify({
      primary: { id: "categories/gcid:plumber", name: "Plumber" },
      additional: [{ id: "categories/gcid:beauty_salon", name: "Beauty salon" }],
    });
    await approve(actionId, forged);
    await handleGbpApply({ actionId }, ctx);

    const done = await statusOf(actionId);
    expect(done.status).toBe("FAILED");
    expect(done.lastError).toMatch(/main category/i);
    const listing = (await activeProvider.listLocations(owner)).find((l) => l.resourceName === resource);
    expect(listing?.categories.primary?.id).toBe("categories/gcid:hair_salon");
  });

  it("is never auto-approved, even when profile updates are set to auto-approve", async () => {
    const { maybeAutoApproveActions } = await import("@/server/automation/auto-approve");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("auto");
    activeProvider = makeProvider();
    await prisma.business.update({
      where: { id: businessId },
      data: { automationPolicy: { GBP_PROFILE_UPDATE: "AUTO_APPROVE" } },
    });

    const { actionId } = await propose(businessId, resource, {
      kind: "add",
      id: "categories/gcid:spa",
      name: "Spa",
    });
    const result = await maybeAutoApproveActions(businessId, [actionId]);

    expect(result.approved).toBe(0);
    expect((await statusOf(actionId)).status).toBe("AWAITING_APPROVAL");
  });

  it("is not closed out by a detection run", async () => {
    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("detect");
    activeProvider = makeProvider();

    const { actionId } = await propose(businessId, resource, {
      kind: "add",
      id: "categories/gcid:spa",
      name: "Spa",
    });
    await handleGbpDetect({ businessId });

    expect((await statusOf(actionId)).status).toBe("AWAITING_APPROVAL");
  });
});
