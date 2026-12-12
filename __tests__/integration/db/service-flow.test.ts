import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { proposeFromCopy } from "@tests/helpers/propose-from-copy";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import { readSandboxOAuthConfig } from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { JobContext } from "@/server/jobs/types";

/**
 * Services through the real approval flow (ADR 0026): detect proposes the
 * missing services as ONE add-only action, the owner unticks, apply writes only
 * what was approved and keeps every other item on the listing, and read-back
 * confirms. Everything but Google is real; Google is the offline replica, which
 * enforces Google's service-list rules.
 */
let activeProvider: GbpProvider | null = null;
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => activeProvider,
}));

// The cafe listing has no description on Google. After ADR 0031 the sync copies that (empty)
// description into the profile, so detect would then ask the AI for a draft. This suite is about
// services, so the AI is switched off rather than called for real.
jest.mock("@/server/gbp-agent/draft-description", () => ({
  draftProfileDescription: async () => null,
}));

const backend = readSandboxOAuthConfig({
  GBP_SANDBOX_OAUTH_CLIENT_ID: "client-1",
  GBP_SANDBOX_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://localhost:3000/api/gbp/oauth/callback",
  GBP_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
})!;

const run = `sf_${Date.now().toString(36)}`;
// One listing per seeded business; the helper skips ahead to keep dental on even slots.
const COUNT = 24;
const listingName = (n: number) => `locations/${run}_${n}`;
// Care Dental Clinic: eligible, has a structured priced item, predefined services.
const DENTAL = LOCAL_LOCATIONS[3];
// Green Leaf Cafe: Google says it cannot modify its service list.
const CAFE = LOCAL_LOCATIONS[2];
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...(n % 2 === 0 ? DENTAL : CAFE),
  name: listingName(n),
}));
const ctx: JobContext = { attempt: 1, maxAttempts: 4, signal: new AbortController().signal };

/** A test-backend identity that, unlike the hosted sandbox, supports services. */
function makeBackend() {
  const replica = createLocalReplicaFetch({ locations: LISTINGS });
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
      return new Response(JSON.stringify({ access_token: "access-1" }), { status: 200 });
    }
    return replica(input, { ...init, headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` } });
  };
  const provider = new OAuthGbpProvider(
    {
      id: "sandbox",
      displayName: "Test (services)",
      isSandbox: true,
      capabilities: { ...SANDBOX_CAPABILITIES, services: "supported" },
    },
    { backend, store: memoryTokenStore("refresh-1"), fetchImpl }
  );
  return { provider, replica };
}

describeWithTestDatabase("services approval flow (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];
  let replica: typeof fetch;

  /** Even index = eligible dental listing; odd = the cafe that cannot edit services. */
  async function seedBusiness(label: string, services: string[], eligible = true) {
    if (eligible !== (seq % 2 === 0)) seq += 1;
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
            services: {
              create: services.map((name, sortOrder) => ({ name, sortOrder })),
            },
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

  async function servicesAction(businessId: string, status = "AWAITING_APPROVAL") {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findFirst({
      where: { businessId, status: status as never, recommendation: { key: "gbp.sync.services" } },
      select: { id: true, payload: true },
    });
  }

  async function detect(businessId: string) {
    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    await handleGbpDetect({ businessId });
  }

  /**
   * What the Approve button does for services, minus the web request: tick rows
   * (by name here, by position in the real form), check descriptions against the
   * category pack, remember them on the profile, then approve.
   */
  async function approve(
    actionId: string,
    proposed: string,
    tickedNames: string[],
    options: {
      pack?: "general" | "healthcare";
      edits?: Record<string, string>;
      businessId?: string;
    } = {}
  ) {
    const { chooseServices, parseServiceValue } = await import("@/server/actions/payload");
    const { transitionAction } = await import("@/server/actions/store");
    const { saveServiceDescriptions } = await import("@/server/business/service-descriptions");
    const names = parseServiceValue(proposed)?.add.map((s) => s.name) ?? [];
    const picks = tickedNames.map((name) => ({
      index: names.indexOf(name),
      description: options.edits?.[name],
    }));
    const chosen = chooseServices(proposed, picks, options.pack ?? "general");
    if (!chosen.ok) throw new Error(chosen.error);
    if (options.businessId) await saveServiceDescriptions(options.businessId, chosen.descriptions);
    await transitionAction(actionId, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "services", value: chosen.value },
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

  /** The listing's service list exactly as Google holds it (raw JSON). */
  async function rawItems(resource: string) {
    const url = new URL(`/v1/${resource}`, "https://gbp-local-replica.invalid");
    url.searchParams.set("readMask", "serviceItems");
    const response = await replica(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
    });
    return ((await response.json()).serviceItems ?? []) as Record<string, unknown>[];
  }

  const labelsOf = (items: Record<string, unknown>[]) =>
    items.flatMap((item) => {
      const name = (item.freeFormServiceItem as { label?: { displayName?: string } } | undefined)
        ?.label?.displayName;
      return name ? [name] : [];
    });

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
    const made = makeBackend();
    activeProvider = made.provider;
    replica = made.replica;
  });

  it("proposes the missing services as one action, adds only the ticked ones, and keeps every other item", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId, resource } = await seedBusiness("happy", [
      "Dental checkup", // already on Google
      "Teeth whitening", // already on Google
      "Braces", // predefined for the category: never a free-form duplicate
      "Wisdom tooth removal",
      "Dental implants",
    ]);
    const before = await rawItems(resource);

    await detect(businessId);
    const action = await servicesAction(businessId);
    expect(action).not.toBeNull();
    const proposed = (action!.payload as { value: string }).value;
    expect(JSON.parse(proposed).add.map((s: { name: string }) => s.name)).toEqual([
      "Wisdom tooth removal",
      "Dental implants",
    ]);

    // The owner unticks "Dental implants".
    await approve(action!.id, proposed, ["Wisdom tooth removal"]);
    await handleGbpApply({ actionId: action!.id }, ctx);

    expect((await statusOf(action!.id)).status).toBe("VERIFIED");
    const after = await rawItems(resource);
    // Everything Google already had is back, untouched (structured id, price, language code).
    expect(after.slice(0, before.length)).toEqual(before);
    expect(JSON.stringify(after)).toContain('"units":"25000"');
    expect(labelsOf(after)).toContain("Wisdom tooth removal");
    expect(labelsOf(after)).not.toContain("Dental implants");
    expect(labelsOf(after)).not.toContain("Braces");
  });

  it("stops proposing once Google has the services, and closes the recommendation", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("done", ["Wisdom tooth removal"]);

    await detect(businessId);
    const action = await servicesAction(businessId);
    await approve(action!.id, (action!.payload as { value: string }).value, ["Wisdom tooth removal"]);
    await handleGbpApply({ actionId: action!.id }, ctx);
    await detect(businessId);

    expect(await servicesAction(businessId)).toBeNull();
    const recommendation = await prisma.recommendation.findUniqueOrThrow({
      where: { businessId_key: { businessId, key: "gbp.sync.services" } },
      select: { status: true },
    });
    expect(recommendation.status).toBe("RESOLVED");
  });

  it("is never auto-approved, even when profile updates are set to auto-approve", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("auto", ["Wisdom tooth removal"]);
    await prisma.business.update({
      where: { id: businessId },
      data: { automationPolicy: { GBP_PROFILE_UPDATE: "AUTO_APPROVE" } },
    });

    await detect(businessId);

    const action = await servicesAction(businessId);
    expect(action).not.toBeNull();
    expect((await statusOf(action!.id)).status).toBe("AWAITING_APPROVAL");
    // After ADR 0031 detect no longer proposes phone/description (the sync refreshes the copy
    // from Google). The owner edits them AFTER the sync, and the push-back proposal is created
    // from the copy, as the old detect did.
    await prisma.location.updateMany({ where: { businessId }, data: { phone: "+919111111111" } });
    await prisma.business.update({ where: { id: businessId }, data: { description: "Our own new text" } });
    await proposeFromCopy(businessId);
    // Critical means all of it (ADR 0027): the phone and description differences
    // wait for the owner too, even though the stored policy says AUTO_APPROVE.
    const all = await prisma.action.findMany({
      where: { businessId },
      select: { status: true, autoApproved: true },
    });
    expect(all.length).toBeGreaterThan(1);
    expect(all.every((a) => a.status === "AWAITING_APPROVAL" && !a.autoApproved)).toBe(true);
  });

  it("proposes nothing for a listing Google says cannot modify its services", async () => {
    const { businessId } = await seedBusiness("ineligible", ["Espresso"], false);

    await detect(businessId);

    expect(await servicesAction(businessId)).toBeNull();
  });

  it("refuses to send if an approved services action reaches an ineligible listing", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { transitionAction } = await import("@/server/actions/store");
    const { businessId, resource } = await seedBusiness("forced", ["Espresso"], false);
    const recommendation = await prisma.recommendation.create({
      data: {
        businessId,
        key: "gbp.sync.services",
        title: "t",
        detail: "d",
        severity: "MEDIUM",
        evidenceLevel: "CANONICAL",
      },
      select: { id: true },
    });
    const value = JSON.stringify({ add: [{ name: "Espresso" }] });
    const action = await prisma.action.create({
      data: {
        businessId,
        recommendationId: recommendation.id,
        type: "GBP_PROFILE_UPDATE",
        channel: "GOOGLE_BUSINESS_PROFILE",
        idempotencyKey: `${run}-forced`,
        externalRef: `sandbox:${resource}`,
        payload: { field: "services", value, current: null },
      },
      select: { id: true },
    });
    await transitionAction(action.id, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: "services", value },
      approvedAt: new Date(),
    });

    await handleGbpApply({ actionId: action.id }, ctx);

    const done = await statusOf(action.id);
    expect(done.status).toBe("FAILED");
    expect(done.lastError).toMatch(/does not let this profile edit its services/i);
    expect(labelsOf(await rawItems(resource))).not.toContain("Espresso");
  });

  describe("descriptions", () => {
    const descriptionOnGoogle = (items: Record<string, unknown>[], name: string) =>
      items.flatMap((item) => {
        const label = (
          item.freeFormServiceItem as
            | { label?: { displayName?: string; description?: string } }
            | undefined
        )?.label;
        return label?.displayName === name ? [label.description ?? null] : [];
      })[0];

    it("sends the edited description to Google and remembers it on the profile", async () => {
      const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
      const { prisma } = await import("@/lib/prisma");
      const { businessId, resource } = await seedBusiness("desc", ["Wisdom tooth removal"]);

      await detect(businessId);
      const action = await servicesAction(businessId);
      await approve(
        action!.id,
        (action!.payload as { value: string }).value,
        ["Wisdom tooth removal"],
        {
          businessId,
          edits: { "Wisdom tooth removal": "  Removal of impacted wisdom teeth,   day-care. " },
        }
      );
      await handleGbpApply({ actionId: action!.id }, ctx);

      expect((await statusOf(action!.id)).status).toBe("VERIFIED");
      expect(descriptionOnGoogle(await rawItems(resource), "Wisdom tooth removal")).toBe(
        "Removal of impacted wisdom teeth, day-care."
      );
      const saved = await prisma.service.findFirstOrThrow({
        where: { businessId, name: "Wisdom tooth removal" },
        select: { description: true },
      });
      expect(saved.description).toBe("Removal of impacted wisdom teeth, day-care.");
    });

    it("proposes the profile's own description next time, so detection stays stable", async () => {
      const { prisma } = await import("@/lib/prisma");
      const { businessId } = await seedBusiness("stable", ["Wisdom tooth removal"]);
      await prisma.service.updateMany({
        where: { businessId },
        data: { description: "Day-care procedure." },
      });

      await detect(businessId);

      const action = await servicesAction(businessId);
      expect(JSON.parse((action!.payload as { value: string }).value).add).toEqual([
        { name: "Wisdom tooth removal", description: "Day-care procedure." },
      ]);
    });

    it("blocks a cure claim for a healthcare business at approval, and sends nothing", async () => {
      const { businessId, resource } = await seedBusiness("claim", ["Wisdom tooth removal"]);
      await detect(businessId);
      const action = await servicesAction(businessId);

      await expect(
        approve(action!.id, (action!.payload as { value: string }).value, ["Wisdom tooth removal"], {
          pack: "healthcare",
          edits: { "Wisdom tooth removal": "This treatment cures gum disease for good." },
        })
      ).rejects.toThrow(/cure/i);
      expect((await statusOf(action!.id)).status).toBe("AWAITING_APPROVAL");
      expect(labelsOf(await rawItems(resource))).not.toContain("Wisdom tooth removal");
    });

    it("re-checks descriptions when sending, so text that slipped past approval never reaches Google", async () => {
      const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
      const { prisma } = await import("@/lib/prisma");
      const { transitionAction } = await import("@/server/actions/store");
      const { businessId, resource } = await seedBusiness("recheck", ["Wisdom tooth removal"]);
      // A dental clinic is a healthcare business (guardrail pack chosen from its category).
      await detect(businessId);
      const action = await servicesAction(businessId);
      const value = JSON.stringify({
        add: [{ name: "Wisdom tooth removal", description: "A miracle cure with no side effects." }],
      });
      await transitionAction(action!.id, "AWAITING_APPROVAL", "APPROVED", {
        approvedPayload: { field: "services", value },
        approvedAt: new Date(),
      });
      await prisma.business.update({ where: { id: businessId }, data: { category: "Dentist" } });

      await handleGbpApply({ actionId: action!.id }, ctx);

      const done = await statusOf(action!.id);
      expect(done.status).toBe("FAILED");
      expect(done.lastError).toMatch(/Wisdom tooth removal: .*cure/i);
      expect(labelsOf(await rawItems(resource))).not.toContain("Wisdom tooth removal");
    });
  });
});
