import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { destination } from "@tests/helpers/redirect";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import { readSandboxOAuthConfig } from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";

/**
 * "Draft descriptions with AI" on the services approval screen against a real
 * database. The point is that drafting changes the waiting request IN PLACE and
 * the next real profile check still finds it as the same one action (no
 * replacement, no duplicate), that text the owner typed is never overwritten, and
 * that a failed check saves nothing. Google is the offline replica; the AI drafter
 * is mocked; auth and redirects are the usual mocks.
 */
let activeProvider: GbpProvider | null = null;
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => activeProvider,
}));

const requireRole = jest.fn();
const getWorkspace = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: () => getWorkspace(),
}));

const isLlmConfigured = jest.fn();
jest.mock("@/server/llm/config", () => ({ isLlmConfigured: () => isLlmConfigured() }));

const draftServiceDescriptions = jest.fn();
jest.mock("@/server/gbp-agent/draft-service-descriptions", () => ({
  draftServiceDescriptions: (...args: unknown[]) => draftServiceDescriptions(...args),
}));

const backend = readSandboxOAuthConfig({
  GBP_SANDBOX_OAUTH_CLIENT_ID: "client-1",
  GBP_SANDBOX_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://localhost:3000/api/gbp/oauth/callback",
  GBP_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
})!;

const run = `sd_${Date.now().toString(36)}`;
const COUNT = 24;
const listingName = (n: number) => `locations/${run}_${n}`;
// Care Dental Clinic: eligible, with a main category, so detection proposes services.
const LISTINGS = Array.from({ length: COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[3],
  name: listingName(n),
}));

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
      displayName: "Test (services)",
      isSandbox: true,
      capabilities: { ...SANDBOX_CAPABILITIES, services: "supported" },
    },
    { backend, store: memoryTokenStore("refresh-1"), fetchImpl }
  );
}

// After ADR 0031 the profile check also copies Google's own services into the owner's copy
// (no description). They are never drafted and never part of the proposal, but they are
// rows now, so the "nothing else changed" checks list them too. That includes a predefined
// (structured) service the listing has ("Braces"), which Google shows as a service as well.
const SYNCED_FROM_GOOGLE = {
  "Braces": null,
  "Dental checkup": null,
  "Teeth whitening": null,
  "Night emergency": null,
};

/** A form post: the fields, plus one `service` entry per ticked row (the checkboxes), as the browser sends them. */
function form(fields: Record<string, string>, ticks: readonly number[]): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  for (const index of ticks) data.append("service", String(index));
  return data;
}

describeWithTestDatabase("AI-drafted service descriptions (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  async function seedBusiness(label: string, category = "Dentist") {
    const resource = listingName(seq);
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category,
            type: "STOREFRONT",
            // With a description, detection never calls the AI description drafter.
            description: "Care Dental Clinic",
            services: {
              create: ["Wisdom tooth removal", "Dental implants", "Gum care"].map(
                (name, sortOrder) => ({ name, sortOrder })
              ),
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
    const businessId = org.businesses[0].id;
    getWorkspace.mockResolvedValue({
      organizationId: org.id,
      business: { id: businessId, name: `${run}-${label}`, category },
    });
    return businessId;
  }

  async function detect(businessId: string) {
    const { handleGbpDetect } = await import("@/server/actions/gbp-jobs");
    await handleGbpDetect({ businessId });
  }

  async function servicesActions(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findMany({
      where: { businessId, recommendation: { key: "gbp.sync.services" } },
      select: { id: true, status: true, lastError: true, payload: true, idempotencyKey: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async function descriptionsOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.service.findMany({
      where: { businessId },
      orderBy: { sortOrder: "asc" },
      select: { name: true, description: true },
    });
    return Object.fromEntries(rows.map((r) => [r.name, r.description]));
  }

  const valueOf = (payload: unknown) =>
    JSON.parse((payload as { value: string }).value).add as {
      name: string;
      description?: string;
    }[];

  /** Rows 0, 1 and 2 are ticked unless the test says otherwise. */
  async function runDraft(fields: Record<string, string>, ticks: readonly number[] = [0, 1, 2]) {
    const { draftServiceDescriptionsAction } = await import(
      "@/server/actions/service-draft-actions"
    );
    return destination(() => draftServiceDescriptionsAction(form(fields, ticks)));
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
    requireRole.mockReset().mockResolvedValue({ id: "user_1" });
    isLlmConfigured.mockReset().mockReturnValue(true);
    draftServiceDescriptions.mockReset();
  });

  it("fills only the empty rows, keeps what the owner typed, and the next check still finds ONE action", async () => {
    const businessId = await seedBusiness("stable");
    await detect(businessId);
    const [action] = await servicesActions(businessId);
    expect(valueOf(action.payload).map((s) => s.name)).toEqual([
      "Wisdom tooth removal",
      "Dental implants",
      "Gum care",
    ]);
    draftServiceDescriptions.mockResolvedValue({
      status: "ok",
      drafts: new Map([["Dental implants", "Replacement of missing teeth with implants."]]),
      failed: ["Gum care"],
    });

    const result = await runDraft({
      actionId: action.id,
      description_0: "  Removal of impacted  wisdom teeth.  ",
      description_1: "",
      description_2: "",
    });

    // The owner's ticks come back in the address, so the page shows the same ticks again.
    expect(result).toBe(`/actions/${action.id}?drafted=1&failed=1&ticked=0.1.2`);
    // The AI was asked only about the empty rows, never the one the owner typed.
    expect(draftServiceDescriptions).toHaveBeenCalledTimes(1);
    expect(
      (draftServiceDescriptions.mock.calls[0][0] as { names: string[] }).names
    ).toEqual(["Dental implants", "Gum care"]);
    const [after] = await servicesActions(businessId);
    expect(valueOf(after.payload)).toEqual([
      { name: "Wisdom tooth removal", description: "Removal of impacted wisdom teeth." },
      { name: "Dental implants", description: "Replacement of missing teeth with implants." },
      { name: "Gum care" },
    ]);
    expect(await descriptionsOf(businessId)).toEqual({
      "Wisdom tooth removal": "Removal of impacted wisdom teeth.",
      "Dental implants": "Replacement of missing teeth with implants.",
      "Gum care": null,
      ...SYNCED_FROM_GOOGLE,
    });

    // The real profile check runs again: same action, no replacement, no duplicate.
    await detect(businessId);
    const all = await servicesActions(businessId);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: action.id, status: "AWAITING_APPROVAL" });
    expect(all[0].lastError).toBeNull();
  });

  it("saves nothing when text the owner typed fails the checks, and does not call the AI", async () => {
    const businessId = await seedBusiness("typed-fail");
    await detect(businessId);
    const [action] = await servicesActions(businessId);

    const result = await runDraft({
      actionId: action.id,
      description_0: "This treatment cures all gum disease.",
      description_1: "",
      description_2: "",
    });

    expect(decodeURIComponent(result)).toMatch(/Wisdom tooth removal: .*cure/i);
    expect(draftServiceDescriptions).not.toHaveBeenCalled();
    expect(await descriptionsOf(businessId)).toEqual({
      "Wisdom tooth removal": null,
      "Dental implants": null,
      "Gum care": null,
      ...SYNCED_FROM_GOOGLE,
    });
    expect(valueOf((await servicesActions(businessId))[0].payload).some((s) => s.description)).toBe(false);
  });

  it("changes nothing when the AI is off or the call fails", async () => {
    const businessId = await seedBusiness("off");
    await detect(businessId);
    const [action] = await servicesActions(businessId);
    const fields = { actionId: action.id, description_0: "", description_1: "", description_2: "" };

    isLlmConfigured.mockReturnValue(false);
    expect(decodeURIComponent(await runDraft(fields))).toMatch(/isn't switched on/);

    isLlmConfigured.mockReturnValue(true);
    draftServiceDescriptions.mockResolvedValue({ status: "error" });
    expect(decodeURIComponent(await runDraft(fields))).toMatch(/Could not draft/);

    expect(await descriptionsOf(businessId)).toEqual({
      "Wisdom tooth removal": null,
      "Dental implants": null,
      "Gum care": null,
      ...SYNCED_FROM_GOOGLE,
    });
  });

  it("says so when every row already has text, without calling the AI", async () => {
    const businessId = await seedBusiness("full");
    await detect(businessId);
    const [action] = await servicesActions(businessId);

    const result = await runDraft({
      actionId: action.id,
      description_0: "Removal of wisdom teeth.",
      description_1: "Dental implants.",
      description_2: "Care for the gums.",
    });

    expect(decodeURIComponent(result)).toMatch(/already has a description/);
    expect(draftServiceDescriptions).not.toHaveBeenCalled();
  });

  it("writes descriptions ONLY for the ticked services: an unticked one is not asked about and gets no text", async () => {
    const businessId = await seedBusiness("ticks");
    await detect(businessId);
    const [action] = await servicesActions(businessId);
    draftServiceDescriptions.mockResolvedValue({
      status: "ok",
      drafts: new Map([["Gum care", "Care for the gums."]]),
      failed: [],
    });

    // Only "Gum care" (row 2) is ticked; the other two empty rows are left alone.
    const result = await runDraft({ actionId: action.id, description_0: "", description_1: "", description_2: "" }, [2]);

    expect(result).toBe(`/actions/${action.id}?drafted=1&failed=0&ticked=2`);
    expect((draftServiceDescriptions.mock.calls[0][0] as { names: string[] }).names).toEqual(["Gum care"]);
    const [after] = await servicesActions(businessId);
    expect(valueOf(after.payload)).toEqual([
      { name: "Wisdom tooth removal" },
      { name: "Dental implants" },
      { name: "Gum care", description: "Care for the gums." },
    ]);
  });

  it("asks the owner to tick first, without calling the AI, when nothing is ticked", async () => {
    const businessId = await seedBusiness("noticks");
    await detect(businessId);
    const [action] = await servicesActions(businessId);

    const result = await runDraft({ actionId: action.id, description_0: "", description_1: "", description_2: "" }, []);

    expect(decodeURIComponent(result)).toMatch(/Tick the services you offer first/);
    expect(draftServiceDescriptions).not.toHaveBeenCalled();
  });

  it("keeps where each Google-listed service came from, so none of them turns into a ticked one", async () => {
    const { saveSuggestions } = await import("@/server/actions/store");
    const { serializeServiceValue } = await import("@/server/actions/payload");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("googlelist");
    const target = (await prisma.channelProfile.findFirstOrThrow({ where: { location: { businessId } }, select: { externalId: true } })).externalId!;
    await saveSuggestions({
      businessId,
      externalRef: target,
      checkedFields: [],
      suggestions: [
        {
          field: "services",
          value: serializeServiceValue({
            add: [
              { name: "Delivery", source: "google_list", evidence: "we deliver medicines" },
              { name: "Vaccinations", source: "google_list" },
            ],
          }),
          current: null,
          title: "Choose the services you offer on Google",
          detail: "x",
          severity: "MEDIUM",
        },
      ],
    });
    const open = (await servicesActions(businessId)).find((a) => a.status === "AWAITING_APPROVAL")!;
    draftServiceDescriptions.mockResolvedValue({ status: "ok", drafts: new Map([["Delivery", "We deliver medicines to homes."]]), failed: [] });

    const result = await runDraft({ actionId: open.id, description_0: "", description_1: "" }, [0]);

    expect(result).toBe(`/actions/${open.id}?drafted=1&failed=0&ticked=0`);
    const [after] = (await servicesActions(businessId)).filter((a) => a.id === open.id);
    expect(valueOf(after.payload)).toEqual([
      { name: "Delivery", description: "We deliver medicines to homes.", source: "google_list", evidence: "we deliver medicines" },
      { name: "Vaccinations", source: "google_list" },
    ]);
  });

  it("leaves a request that was already handled alone, and cannot touch another business's", async () => {
    const { prisma } = await import("@/lib/prisma");
    const mine = await seedBusiness("handled");
    await detect(mine);
    const [action] = await servicesActions(mine);
    await prisma.action.update({ where: { id: action.id }, data: { status: "DISMISSED" } });

    expect(await runDraft({ actionId: action.id, description_0: "" })).toBe("/actions");

    const theirs = await seedBusiness("theirs");
    await detect(theirs);
    const [theirAction] = await servicesActions(theirs);
    // Signed in as `mine` again: the other business's action id is simply not found.
    getWorkspace.mockResolvedValue({
      organizationId: "x",
      business: { id: mine, name: "mine", category: "Dentist" },
    });
    expect(await runDraft({ actionId: theirAction.id, description_0: "" })).toBe("/actions");
    expect(draftServiceDescriptions).not.toHaveBeenCalled();
    expect(await descriptionsOf(theirs)).toEqual({
      "Wisdom tooth removal": null,
      "Dental implants": null,
      "Gum care": null,
      ...SYNCED_FROM_GOOGLE,
    });
  });
});
