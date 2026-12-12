import { describeWithTestDatabase } from "@tests/helpers/test-database";
import type { JobContext } from "@/server/jobs/types";

/**
 * "Build your website" through the real approval spine and the real database (slices A1 to A6 of the plan): one
 * proposal per business, repeatable test runs, approval that queues the build job, the honest "not connected"
 * failure, retry, and the agent's day-3 rule. No Google is connected anywhere here: a website is not a Google feature.
 */
jest.mock("@/server/jobs/kick", () => ({ kickJobs: jest.fn(), runDueJobs: jest.fn() }));

const run = `wsf_${Date.now().toString(36)}`;
const ctx: JobContext = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };
const DAY = 24 * 60 * 60 * 1000;

describeWithTestDatabase("website build flow (real database)", () => {
  let seq = 0;
  const orgIds: string[] = [];

  /** A business with a location and NO Google connection, created `ageDays` ago. */
  async function seedBusiness(label: string, options: { ageDays?: number; website?: string } = {}) {
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}-${seq}`,
        businesses: {
          create: {
            name: `${run}-${label}-${seq}`,
            category: "Pharmacy",
            type: "STOREFRONT",
            website: options.website ?? null,
            createdAt: new Date(Date.now() - (options.ageDays ?? 0) * DAY),
            locations: { create: { city: "Raipur", isPrimary: true, phone: "+919876543210" } },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return { businessId: org.businesses[0].id };
  }

  async function rowOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { type: true, channel: true, status: true, payload: true, approvedPayload: true, lastError: true, attempts: true },
    });
  }

  async function jobsFor(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.job.findMany({ where: { type: "website.build.apply", payload: { path: ["actionId"], equals: actionId } } });
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { type: { in: ["website.build.apply", "website.propose"] } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("makes ONE awaiting action without any Google connection, and a double tap opens the same one", async () => {
    const { businessId } = await seedBusiness("one");
    const { proposeWebsite } = await import("@/server/website/propose");

    const first = await proposeWebsite(businessId, { source: "owner_click" });
    const second = await proposeWebsite(businessId, { source: "owner_click" });
    if (!first.ok || !second.ok) throw new Error("expected both to succeed");

    expect(second.actionId).toBe(first.actionId);
    expect(second.created).toBe(false);
    expect(await rowOf(first.actionId)).toMatchObject({
      type: "WEBSITE_GENERATE",
      channel: "WEBSITE",
      status: "AWAITING_APPROVAL",
      payload: { source: "owner_click", language: "en", contextVersion: 1 },
    });
    // The business details are NOT frozen into the proposal: they are read fresh when the build runs.
    expect(JSON.stringify((await rowOf(first.actionId)).payload)).not.toContain("Raipur");
  });

  it("lets a tester run the test tool again and again: every run is its own action", async () => {
    const { businessId } = await seedBusiness("dev");
    const { proposeWebsite } = await import("@/server/website/propose");
    const { approveWebsiteBuild } = await import("@/server/website/approve");
    const { handleWebsiteBuildApply } = await import("@/server/website/jobs");

    const ids: string[] = [];
    for (let n = 0; n < 3; n += 1) {
      const proposed = await proposeWebsite(businessId, { source: "dev_tool", instructions: `run ${n}` });
      if (!proposed.ok) throw new Error(proposed.error);
      ids.push(proposed.actionId);
      await approveWebsiteBuild({ actionId: proposed.actionId, businessId, userId: "u1" });
      await handleWebsiteBuildApply({ actionId: proposed.actionId }, ctx);
    }

    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect((await rowOf(id)).status).toBe("FAILED");

    // Still ONE site record for the business, however many runs.
    const { prisma } = await import("@/lib/prisma");
    expect(await prisma.websiteSite.count({ where: { businessId } })).toBe(1);
  });

  it("keeps test-tool runs out of Needs you, but still shows a failed owner or agent build", async () => {
    const { businessId } = await seedBusiness("feed");
    const { proposeWebsite } = await import("@/server/website/propose");
    const { approveWebsiteBuild } = await import("@/server/website/approve");
    const { handleWebsiteBuildApply } = await import("@/server/website/jobs");
    const { loadAttentionFeed } = await import("@/server/attention/feed");

    for (let n = 0; n < 3; n += 1) {
      const dev = await proposeWebsite(businessId, { source: "dev_tool" });
      if (!dev.ok) throw new Error(dev.error);
      await approveWebsiteBuild({ actionId: dev.actionId, businessId, userId: "u1" });
      await handleWebsiteBuildApply({ actionId: dev.actionId }, ctx);
    }
    expect((await loadAttentionFeed(businessId, 20)).failedCount).toBe(0);

    const real = await proposeWebsite(businessId, { source: "owner_click" });
    if (!real.ok) throw new Error(real.error);
    await approveWebsiteBuild({ actionId: real.actionId, businessId, userId: "u1" });
    await handleWebsiteBuildApply({ actionId: real.actionId }, ctx);
    const feed = await loadAttentionFeed(businessId, 20);
    expect(feed.failedCount).toBe(1);
    expect(feed.items.find((i) => i.kind === "failed")?.href).toBe(`/actions/${real.actionId}`);
  });

  it("approves with the owner's cleaned note, queues the heavy build job once, and a double tap queues nothing more", async () => {
    const { businessId } = await seedBusiness("approve");
    const { proposeWebsite } = await import("@/server/website/propose");
    const { approveWebsiteBuild } = await import("@/server/website/approve");
    const proposed = await proposeWebsite(businessId, { source: "owner_click" });
    if (!proposed.ok) throw new Error(proposed.error);

    const result = await approveWebsiteBuild({
      actionId: proposed.actionId,
      businessId,
      userId: "u1",
      instructions: "  Show   our menu\u0000 ",
    });
    const again = await approveWebsiteBuild({ actionId: proposed.actionId, businessId, userId: "u1" });

    expect(result).toEqual({ ok: true });
    expect(again).toEqual({ ok: true });
    expect(await rowOf(proposed.actionId)).toMatchObject({
      status: "APPROVED",
      approvedPayload: { source: "owner_click", instructions: "Show our menu" },
    });
    expect(await jobsFor(proposed.actionId)).toHaveLength(1);
  });

  it("does not let another business approve it (tenant scope)", async () => {
    const mine = await seedBusiness("mine");
    const other = await seedBusiness("other");
    const { proposeWebsite } = await import("@/server/website/propose");
    const { approveWebsiteBuild } = await import("@/server/website/approve");
    const proposed = await proposeWebsite(mine.businessId, { source: "owner_click" });
    if (!proposed.ok) throw new Error(proposed.error);

    const result = await approveWebsiteBuild({ actionId: proposed.actionId, businessId: other.businessId, userId: "u2" });
    expect(result.ok).toBe(false);
    expect((await rowOf(proposed.actionId)).status).toBe("AWAITING_APPROVAL");
    expect(await jobsFor(proposed.actionId)).toHaveLength(0);
  });

  it("fails HONESTLY while no builder is connected: FAILED with the reason, the site never building or live, and retry runs the job again", async () => {
    const { businessId } = await seedBusiness("honest");
    const { proposeWebsite } = await import("@/server/website/propose");
    const { approveWebsiteBuild } = await import("@/server/website/approve");
    const { handleWebsiteBuildApply, WEBSITE_BUILDER_NOT_CONNECTED } = await import("@/server/website/jobs");
    const proposed = await proposeWebsite(businessId, { source: "owner_click" });
    if (!proposed.ok) throw new Error(proposed.error);

    await approveWebsiteBuild({ actionId: proposed.actionId, businessId, userId: "u1" });
    await handleWebsiteBuildApply({ actionId: proposed.actionId }, ctx);

    expect(await rowOf(proposed.actionId)).toMatchObject({ status: "FAILED", lastError: WEBSITE_BUILDER_NOT_CONNECTED });
    const { prisma } = await import("@/lib/prisma");
    expect(await prisma.websiteSite.findUniqueOrThrow({ where: { businessId } })).toMatchObject({
      status: "NOT_STARTED",
      liveUrl: null,
      externalAppId: null,
      lastError: WEBSITE_BUILDER_NOT_CONNECTED,
    });

    // Retry (the "Try again" button): the same action runs the job again, with its own job row.
    const retried = await approveWebsiteBuild({ actionId: proposed.actionId, businessId, userId: "u1", from: "FAILED" });
    expect(retried).toEqual({ ok: true });
    expect((await rowOf(proposed.actionId)).status).toBe("APPROVED");
    expect(await jobsFor(proposed.actionId)).toHaveLength(2);
  });

  it("an owner click is refused once the site is live or being built, but the test tool still runs", async () => {
    const { businessId } = await seedBusiness("live");
    const { prisma } = await import("@/lib/prisma");
    await prisma.websiteSite.create({ data: { businessId, status: "LIVE", liveUrl: "https://example.test" } });
    const { proposeWebsite } = await import("@/server/website/propose");

    expect(await proposeWebsite(businessId, { source: "owner_click" })).toEqual({ ok: false, error: "Your website is already live." });
    expect(await proposeWebsite(businessId, { source: "agent" })).toEqual({ ok: false, error: "Your website is already live." });
    expect((await proposeWebsite(businessId, { source: "dev_tool" })).ok).toBe(true);
  });

  describe("the agent's rule (website.propose)", () => {
    async function propose(businessId: string) {
      const { handleWebsitePropose } = await import("@/server/website/jobs");
      await handleWebsitePropose({ businessId }, ctx);
      const { prisma } = await import("@/lib/prisma");
      return prisma.action.findMany({ where: { businessId, type: "WEBSITE_GENERATE" }, select: { id: true, status: true, payload: true } });
    }

    it("suggests nothing on day 1, one thing after 3 days, and never twice", async () => {
      const young = await seedBusiness("young", { ageDays: 1 });
      expect(await propose(young.businessId)).toHaveLength(0);

      const old = await seedBusiness("old", { ageDays: 4 });
      const first = await propose(old.businessId);
      expect(first).toHaveLength(1);
      expect(first[0]).toMatchObject({ status: "AWAITING_APPROVAL", payload: { source: "agent" } });
      expect(await propose(old.businessId)).toHaveLength(1);
    });

    it("works without Google: an unconnected business still gets the suggestion", async () => {
      const { businessId } = await seedBusiness("nogoogle", { ageDays: 4 });
      expect(await propose(businessId)).toHaveLength(1);
    });

    it("suggests nothing to a business that has a website, or that switched suggestions off", async () => {
      const has = await seedBusiness("has", { ageDays: 10, website: "https://already.example" });
      expect(await propose(has.businessId)).toHaveLength(0);

      const off = await seedBusiness("off", { ageDays: 10 });
      const { prisma } = await import("@/lib/prisma");
      await prisma.business.update({ where: { id: off.businessId }, data: { websiteSuggestions: { enabled: false, delayDays: 3 } } });
      expect(await propose(off.businessId)).toHaveLength(0);
    });

    it("rests 30 days after 'not now'", async () => {
      const { businessId } = await seedBusiness("rest", { ageDays: 10 });
      const [action] = await propose(businessId);
      const { prisma } = await import("@/lib/prisma");
      await prisma.action.update({ where: { id: action.id }, data: { status: "DISMISSED" } });
      expect(await propose(businessId)).toHaveLength(1); // still only the dismissed one: nothing new
      expect((await propose(businessId))[0].status).toBe("DISMISSED");
    });

    it("test-tool runs never block or delay the agent's own suggestion", async () => {
      const { businessId } = await seedBusiness("devfirst", { ageDays: 10 });
      const { proposeWebsite } = await import("@/server/website/propose");
      const { approveWebsiteBuild } = await import("@/server/website/approve");
      const dev = await proposeWebsite(businessId, { source: "dev_tool" });
      if (!dev.ok) throw new Error(dev.error);
      await approveWebsiteBuild({ actionId: dev.actionId, businessId, userId: "u1" });

      const actions = await propose(businessId);
      expect(actions.filter((a) => (a.payload as { source: string }).source === "agent")).toHaveLength(1);
    });
  });
});
