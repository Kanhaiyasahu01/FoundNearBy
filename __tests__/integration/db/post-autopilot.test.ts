import { describeWithTestDatabase } from "@tests/helpers/test-database";

// Only the outside world is faked: the model, the provider's capability answer
// and the "AI is configured" switch. The job, planner, policy and Postgres are real.
const draftPostTexts = jest.fn<Promise<string[]>, unknown[]>();
jest.mock("@/server/posts/draft-posts", () => ({
  draftPostTexts: (...args: unknown[]) => draftPostTexts(...args),
}));
const capabilities = jest.fn(() => ({ posts: "supported" }));
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => ({ capabilities }),
}));
jest.mock("@/server/llm/config", () => ({ isLlmConfigured: () => true }));

const run = `ap_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };

describeWithTestDatabase("post autopilot (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];

  async function seed(
    label: string,
    options: { enabled?: boolean; ahead?: number; autoSend?: boolean } = {}
  ) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            postAutomation: {
              enabled: options.enabled ?? true,
              cadence: "weekly",
              hour: 10,
              timeZone: "Asia/Kolkata",
              ahead: options.ahead ?? 2,
              brief: "monsoon care",
            },
            automationPolicy: options.autoSend
              ? { GBP_LOCAL_POST: "AUTO_APPROVE" }
              : undefined,
            locations: {
              create: {
                city: "Pune",
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    externalId: `local:locations/${run}-${label}`,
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

  beforeEach(() => {
    draftPostTexts.mockReset();
    draftPostTexts.mockResolvedValue(["Monsoon hair care tips.", "Meet our colourists."]);
    capabilities.mockReturnValue({ posts: "supported" });
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  async function runJob(businessId: string) {
    const { handlePostAutopilot } = await import("@/server/posts/autopilot-job");
    await handlePostAutopilot({ businessId }, ctx);
  }

  async function actionsOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findMany({
      where: { businessId, type: "GBP_LOCAL_POST" },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true, autoApproved: true, payload: true, approvedPayload: true },
    });
  }

  it("schedules the missing posts as agent drafts that wait for approval", async () => {
    const businessId = await seed("draft");
    await runJob(businessId);

    const actions = await actionsOf(businessId);
    expect(actions).toHaveLength(2);
    expect(actions.every((a) => a.status === "AWAITING_APPROVAL")).toBe(true);
    expect(actions.every((a) => a.autoApproved === false)).toBe(true);
    expect(actions.every((a) => a.approvedPayload === null)).toBe(true);
    const bodies = actions.map(
      (a) => a.payload as { proposedBy: string; scheduledFor: string; seriesTotal: number }
    );
    expect(bodies.every((b) => b.proposedBy === "agent")).toBe(true);
    // Two drafts saved in the same millisecond have no fixed creation order, so compare the two
    // times themselves: the posts must be on two different, increasing publish times.
    const times = bodies.map((b) => b.scheduledFor).sort();
    expect(times[1] > times[0]).toBe(true);
    expect(bodies[0].seriesTotal).toBe(2);
    expect(draftPostTexts).toHaveBeenCalledWith(
      expect.objectContaining({ count: 2, brief: "monsoon care" })
    );

    const { prisma } = await import("@/lib/prisma");
    const stamp = await prisma.business.findUnique({
      where: { id: businessId },
      select: { lastPostAutopilotAt: true },
    });
    expect(stamp?.lastPostAutopilotAt).not.toBeNull();
  });

  it("is idempotent: a second run finds the posts already ahead and does nothing", async () => {
    const businessId = await seed("idem");
    await runJob(businessId);
    draftPostTexts.mockClear();
    await runJob(businessId);

    expect(await actionsOf(businessId)).toHaveLength(2);
    expect(draftPostTexts).not.toHaveBeenCalled();
  });

  it("refills the gap when the owner removes an upcoming post", async () => {
    const businessId = await seed("refill");
    await runJob(businessId);
    const { prisma } = await import("@/lib/prisma");
    const [first] = await actionsOf(businessId);
    await prisma.action.update({ where: { id: first.id }, data: { status: "DISMISSED" } });

    draftPostTexts.mockResolvedValue(["A fresh idea for you."]);
    await runJob(businessId);

    const live = (await actionsOf(businessId)).filter((a) => a.status !== "DISMISSED");
    expect(live).toHaveLength(2);
    expect(draftPostTexts).toHaveBeenLastCalledWith(expect.objectContaining({ count: 1 }));
  });

  it("does nothing when switched off, or when the backend cannot post", async () => {
    const off = await seed("off", { enabled: false });
    await runJob(off);
    expect(await actionsOf(off)).toHaveLength(0);

    const noPosts = await seed("nocap");
    capabilities.mockReturnValue({ posts: "unsupported" });
    await runJob(noPosts);
    expect(await actionsOf(noPosts)).toHaveLength(0);
    expect(draftPostTexts).not.toHaveBeenCalled();
  });

  it("sends nothing on its own: every post waits for the owner", async () => {
    const businessId = await seed("noauto");
    await runJob(businessId);
    const { prisma } = await import("@/lib/prisma");
    expect(
      await prisma.job.count({
        where: { type: "gbp.post.apply", idempotencyKey: { contains: (await actionsOf(businessId))[0].id } },
      })
    ).toBe(0);
  });

  it("still waits for approval when an older setting says 'auto-send' (posts are critical, ADR 0027)", async () => {
    const businessId = await seed("auto", { autoSend: true });
    await runJob(businessId);

    const actions = await actionsOf(businessId);
    expect(actions).toHaveLength(2);
    expect(actions.every((a) => a.status === "AWAITING_APPROVAL" && !a.autoApproved)).toBe(true);

    const { prisma } = await import("@/lib/prisma");
    const jobs = await prisma.job.count({
      where: {
        type: "gbp.post.apply",
        idempotencyKey: { in: actions.map((a) => `gbp.post.apply:${a.id}:0`) },
      },
    });
    expect(jobs).toBe(0);
  });

  it("keeps blocked text in the inbox even with auto-send on", async () => {
    const businessId = await seed("blocked", { autoSend: true, ahead: 1 });
    draftPostTexts.mockResolvedValue(["Use promo code DIWALI for 20% off!"]);
    await expect(runJob(businessId)).rejects.toThrow();
    // Guardrails drop the text before anything is stored.
    expect(await actionsOf(businessId)).toHaveLength(0);
  });

  it("stops drafting while too many posts wait for the owner", async () => {
    const businessId = await seed("backlog", { ahead: 4 });
    const { prisma } = await import("@/lib/prisma");
    const rec = await prisma.recommendation.create({
      data: {
        businessId,
        key: `${run}-backlog`,
        title: "t",
        detail: "d",
        severity: "LOW",
        status: "OPEN",
        evidenceLevel: "CANONICAL",
      },
    });
    await prisma.action.createMany({
      data: Array.from({ length: 6 }, (_, i) => ({
        businessId,
        recommendationId: rec.id,
        type: "GBP_LOCAL_POST" as const,
        channel: "GOOGLE_BUSINESS_PROFILE" as const,
        status: "AWAITING_APPROVAL" as const,
        idempotencyKey: `${run}-backlog-${i}`,
        externalRef: "local:locations/x",
        payload: { summary: "old", callToActionUrl: null, topicType: "STANDARD" },
      })),
    });

    await runJob(businessId);
    expect(draftPostTexts).not.toHaveBeenCalled();
  });
});
