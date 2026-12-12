import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { buildStoredScan, type ScanInputs } from "@/server/optimization/rules";

const suggestServiceAnswers = jest.fn();
let llmConfigured = false;

jest.mock("@/server/llm/config", () => ({
  ...jest.requireActual("@/server/llm/config"),
  isLlmConfigured: () => llmConfigured,
}));
const draftServiceDescriptions = jest.fn();
jest.mock("@/server/gbp-agent/draft-service-descriptions", () => ({
  draftServiceDescriptions: (...args: unknown[]) => draftServiceDescriptions(...args),
}));
jest.mock("@/server/gbp-agent/suggest-services", () => ({
  suggestServiceAnswers: (...args: unknown[]) => suggestServiceAnswers(...args),
}));

/**
 * The "choose the services you offer" proposal against a real database: built from Google's list for the category
 * (never invented), unticked unless the owner's own words back a service, one open proposal at a time, nothing for an
 * unverified profile, and not closed by the daily check. Runs only against a `*_test` database.
 */
describeWithTestDatabase("services proposal (real database)", () => {
  const run = `sp_${Date.now().toString(36)}`;
  const orgIds: string[] = [];
  const NOW = new Date("2026-11-26T10:00:00.000Z");
  const GOOGLE_LIST = ["Delivery", "Diabetes consultation", "Prescription filling", "Vaccinations"];

  const inputs = (serviceMenu: ScanInputs["serviceMenu"]): ScanInputs => ({
    now: NOW,
    verification: "verified",
    businessType: "STOREFRONT",
    phone: "+91 98765 43210",
    website: "https://shop.example",
    hasAddress: true,
    description: "A pharmacy.",
    categoryWords: ["pharmacy"],
    locality: "Jogipur",
    hasPrimaryCategory: true,
    additionalCategories: 1,
    serviceCount: 0,
    attributeCount: 5,
    openDays: 7,
    photos: null,
    posts: null,
    reviews: null,
    automation: { autoReplyHighStars: false, autoPosts: false },
    customerActions: null,
    serviceMenu,
  });

  async function seed(label: string, opts: { verified?: boolean; menu?: ScanInputs["serviceMenu"]; description?: string } = {}) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Pharmacy",
            type: "STOREFRONT",
            description: opts.description ?? "We fill prescriptions every day and deliver medicines to nearby villages.",
            optimizationScan: JSON.parse(JSON.stringify(buildStoredScan(inputs(opts.menu === undefined ? { offered: GOOGLE_LIST, listed: [] } : opts.menu), null))),
            optimizationScanAt: NOW,
            locations: {
              create: {
                city: "Jogipur",
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    // Test backends (`sandbox:`) are never blocked, so an unverified profile needs a real Google id.
                    externalId: `${opts.verified === false ? "google" : "sandbox"}:locations/${run}${label}`,
                    listingVerification: opts.verified === false ? "UNVERIFIED" : "VERIFIED",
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
    return org.businesses[0].id;
  }

  const valueOf = async (actionId: string) => {
    const { prisma } = await import("@/lib/prisma");
    const action = await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { payload: true, status: true } });
    const payload = action.payload as { field: string; value: string };
    return { field: payload.field, status: action.status, add: JSON.parse(payload.value).add as { name: string; source?: string; evidence?: string }[] };
  };

  beforeEach(() => {
    jest.resetAllMocks();
    llmConfigured = false;
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("without AI: offers Google's whole list as one proposal, nothing backed (so nothing ticked), waiting for approval", async () => {
    const { prepareServicesProposal } = await import("@/server/actions/service-proposal");
    const businessId = await seed("noai");

    const result = await prepareServicesProposal(businessId);

    expect(result).toMatchObject({ ok: true, backed: 0, offered: 4, reused: false });
    if (!result.ok) throw new Error("expected ok");
    const proposal = await valueOf(result.actionId);
    expect(proposal).toMatchObject({ field: "services", status: "AWAITING_APPROVAL" });
    expect(proposal.add.map((s) => s.name)).toEqual(GOOGLE_LIST);
    expect(proposal.add.every((s) => s.source === "google_list" && s.evidence === undefined)).toBe(true);
    expect(suggestServiceAnswers).not.toHaveBeenCalled();
  });

  it("reuses the open proposal instead of making a second one, and the daily check can see it is open", async () => {
    const { prepareServicesProposal } = await import("@/server/actions/service-proposal");
    const { loadOpenServicesActionId } = await import("@/server/actions/open-proposals");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seed("reuse");

    const first = await prepareServicesProposal(businessId);
    const second = await prepareServicesProposal(businessId);

    expect(first.ok && second.ok && first.actionId === second.actionId).toBe(true);
    expect(second).toMatchObject({ ok: true, reused: true });
    expect(await loadOpenServicesActionId(businessId)).toBe(first.ok ? first.actionId : null);
    expect(await prisma.action.count({ where: { businessId, status: "AWAITING_APPROVAL", payload: { path: ["field"], equals: "services" } } })).toBe(1);
  });

  it("with AI: a service backed by a real quote from the owner's text comes first with the quote, an invented quote or a name outside Google's list is dropped", async () => {
    const { prepareServicesProposal } = await import("@/server/actions/service-proposal");
    llmConfigured = true;
    suggestServiceAnswers.mockResolvedValue({
      status: "ok",
      items: [
        { name: "Delivery", evidence: "deliver medicines to nearby villages" },
        { name: "Vaccinations", evidence: "we give flu shots to everyone" },
        { name: "Home nursing", evidence: "We fill prescriptions every day" },
      ],
    });
    const businessId = await seed("ai");

    const result = await prepareServicesProposal(businessId);

    expect(result).toMatchObject({ ok: true, backed: 1 });
    if (!result.ok) throw new Error("expected ok");
    const { add } = await valueOf(result.actionId);
    expect(add[0]).toEqual({ name: "Delivery", source: "google_list", evidence: "deliver medicines to nearby villages" });
    // No description is written while preparing: the AI writes them later, only for the services the owner ticks.
    expect(draftServiceDescriptions).not.toHaveBeenCalled();
    expect(add.slice(1).map((s) => s.name)).toEqual(["Diabetes consultation", "Prescription filling", "Vaccinations"]);
    // Only Delivery carries a quote: it is the only one that starts ticked.
    expect(add.filter((s) => s.evidence).map((s) => s.name)).toEqual(["Delivery"]);
    // The AI saw only Google's list, never an invented name.
    expect(suggestServiceAnswers.mock.calls[0][0].candidates).toEqual(GOOGLE_LIST);
  });

  it("still offers the list unticked when the AI fails or the day's limit is used up", async () => {
    const { prepareServicesProposal } = await import("@/server/actions/service-proposal");
    llmConfigured = true;
    suggestServiceAnswers.mockResolvedValue({ status: "error" });
    const businessId = await seed("aifail");

    const result = await prepareServicesProposal(businessId);

    expect(result).toMatchObject({ ok: true, backed: 0, offered: 4 });
  });

  it("prepares the services at the first check even when this week's run already happened, and not again the same week", async () => {
    const { prepareWeeklyImprovements } = await import("@/server/improvements/weekly");
    const { prisma } = await import("@/lib/prisma");
    llmConfigured = true;
    suggestServiceAnswers.mockResolvedValue({ status: "error" });
    const businessId = await seed("weekly");
    // Profile improvements are on (services only), and this week's run already succeeded for something else:
    // exactly Sunrise Medical's situation, where the weekly slot was used before the services kind existed.
    await prisma.business.update({
      where: { id: businessId },
      data: { profileImprovements: { enabled: true, cadence: "weekly", description: false, attributes: false, services: true } },
    });
    await prisma.agentRun.create({ data: { businessId, kind: "weekly.improvements", status: "SUCCEEDED", completedAt: new Date(), summary: "prepared 1 improvement" } });
    const scan = (await prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { optimizationScan: true } })).optimizationScan;

    const first = await prepareWeeklyImprovements(businessId, scan as never);
    expect(first).toBe(1);
    expect(await prisma.action.count({ where: { businessId, status: "AWAITING_APPROVAL", payload: { path: ["field"], equals: "services" } } })).toBe(1);

    // A second check the same week prepares nothing new: a proposal is open and the kind has been prepared now.
    expect(await prepareWeeklyImprovements(businessId, scan as never)).toBe(0);
    expect(await prisma.action.count({ where: { businessId, payload: { path: ["field"], equals: "services" } } })).toBe(1);
  });

  it("offers nothing when Google lists nothing more, or when the profile is not verified", async () => {
    const { prepareServicesProposal } = await import("@/server/actions/service-proposal");
    const { prisma } = await import("@/lib/prisma");

    const nothingLeft = await seed("none", { menu: { offered: ["Delivery"], listed: ["Delivery"] } });
    expect(await prepareServicesProposal(nothingLeft)).toMatchObject({ ok: false });

    const unverified = await seed("unverified", { verified: false });
    expect(await prepareServicesProposal(unverified)).toMatchObject({ ok: false });
    expect(await prisma.action.count({ where: { businessId: unverified } })).toBe(0);
  });
});
