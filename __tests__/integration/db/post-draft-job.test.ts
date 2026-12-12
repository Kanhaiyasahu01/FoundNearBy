import { describeWithTestDatabase } from "@tests/helpers/test-database";

// The model is the only thing faked: the job, store and database are real.
const draftPostTexts = jest.fn<Promise<string[]>, unknown[]>();
jest.mock("@/server/posts/draft-posts", () => ({
  draftPostTexts: (...args: unknown[]) => draftPostTexts(...args),
}));

const run = `pd_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };

describeWithTestDatabase("post draft job (real database)", () => {
  const orgIds: string[] = [];

  async function seedConnectedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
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

  beforeEach(() => draftPostTexts.mockReset());

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  function payload(businessId: string, batch: string, count: number) {
    return {
      businessId,
      brief: "Monsoon hair care",
      schedule: Array.from({ length: count }, (_, i) =>
        new Date(Date.UTC(2026, 10, 20 + i * 7, 10)).toISOString()
      ),
      seriesId: count > 1 ? batch : null,
      batch,
      title: "Schedule Google post",
    };
  }

  it("stores one agent-marked draft per slot, waiting for approval", async () => {
    const { handleGbpPostDraft } = await import("@/server/posts/draft-job");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedConnectedBusiness("ok");
    draftPostTexts.mockResolvedValue([
      "Keep your hair strong this monsoon.",
      "Meet our colour experts.",
    ]);

    await handleGbpPostDraft(payload(businessId, "batch-ok", 2), ctx);

    const actions = await prisma.action.findMany({
      where: { businessId, type: "GBP_LOCAL_POST" },
      orderBy: { createdAt: "asc" },
      select: { status: true, approvedPayload: true, payload: true },
    });
    expect(actions).toHaveLength(2);
    expect(actions.every((a) => a.status === "AWAITING_APPROVAL")).toBe(true);
    // Drafting never approves or sends anything.
    expect(actions.every((a) => a.approvedPayload === null)).toBe(true);
    const bodies = actions.map(
      (a) => a.payload as { summary: string; proposedBy: string; seriesTotal: number }
    );
    expect(bodies.every((b) => b.proposedBy === "agent")).toBe(true);
    expect(new Set(bodies.map((b) => b.summary)).size).toBe(2);
    expect(bodies[0].seriesTotal).toBe(2);
  });

  it("is idempotent: a repeated batch creates nothing new", async () => {
    const { handleGbpPostDraft } = await import("@/server/posts/draft-job");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedConnectedBusiness("idem");
    draftPostTexts.mockResolvedValue(["One lovely post."]);

    await handleGbpPostDraft(payload(businessId, "batch-idem", 1), ctx);
    await handleGbpPostDraft(payload(businessId, "batch-idem", 1), ctx);

    expect(
      await prisma.action.count({ where: { businessId, type: "GBP_LOCAL_POST" } })
    ).toBe(1);
  });

  it("fails (to retry) when the model gives nothing usable, creating no drafts", async () => {
    const { handleGbpPostDraft } = await import("@/server/posts/draft-job");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedConnectedBusiness("empty");
    draftPostTexts.mockResolvedValue(["  ", ""]);

    await expect(
      handleGbpPostDraft(payload(businessId, "batch-empty", 1), ctx)
    ).rejects.toThrow();
    expect(
      await prisma.action.count({ where: { businessId } })
    ).toBe(0);
  });

  it("does nothing for a business with no connected listing", async () => {
    const { handleGbpPostDraft } = await import("@/server/posts/draft-job");
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-nolink`,
        businesses: {
          create: { name: `${run}-nolink`, category: "Salon", type: "STOREFRONT" },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);

    await handleGbpPostDraft(payload(org.businesses[0].id, "batch-nolink", 1), ctx);
    expect(draftPostTexts).not.toHaveBeenCalled();
  });

  it("reports real progress from the job and its drafts, scoped to the business", async () => {
    const { handleGbpPostDraft, GBP_POST_DRAFT_JOB } = await import(
      "@/server/posts/draft-job"
    );
    const { loadPostDraftProgress, loadDraftedPostTexts } = await import(
      "@/server/posts/draft-status"
    );
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedConnectedBusiness("progress");
    const other = await seedConnectedBusiness("progress-other");
    const batch = "123e4567-e89b-42d3-a456-426614174111";

    const queuedPayload = payload(businessId, batch, 2);
    const job = await prisma.job.create({
      data: {
        type: GBP_POST_DRAFT_JOB,
        payload: queuedPayload,
        idempotencyKey: `${GBP_POST_DRAFT_JOB}:${businessId}:${batch}`,
        maxAttempts: 3,
      },
    });
    expect((await loadPostDraftProgress(businessId, batch)).phase).toBe("queued");

    await prisma.job.update({ where: { id: job.id }, data: { status: "RUNNING", attempts: 1 } });
    expect((await loadPostDraftProgress(businessId, batch)).phase).toBe("writing");

    draftPostTexts.mockResolvedValue(["Post about colour.", "Post about care."]);
    await handleGbpPostDraft(queuedPayload, ctx);
    await prisma.job.update({ where: { id: job.id }, data: { status: "SUCCEEDED" } });
    expect(await loadPostDraftProgress(businessId, batch)).toMatchObject({
      phase: "done",
      title: "2 drafts are ready",
    });

    expect(await loadDraftedPostTexts(businessId, batch)).toEqual([
      "Post about colour.",
      "Post about care.",
    ]);

    // Another tenant cannot see this batch or its texts.
    expect((await loadPostDraftProgress(other, batch)).phase).toBe("missing");
    expect(await loadDraftedPostTexts(other, batch)).toEqual([]);

    await prisma.job.update({
      where: { id: job.id },
      data: { status: "FAILED", attempts: 3 },
    });
    await prisma.action.deleteMany({ where: { businessId } });
    expect((await loadPostDraftProgress(businessId, batch)).phase).toBe("failed");

    // Job rows have no FK to the business, so clean up explicitly.
    await prisma.job.delete({ where: { id: job.id } });
  });

  it("counts AI drafting runs per business for the daily cap", async () => {
    const { canDraftPostsWithAi } = await import("@/server/posts/draft-quota");
    const { DRAFT_RUNS_PER_DAY } = await import("@/server/posts/draft-model");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedConnectedBusiness("quota");
    const other = await seedConnectedBusiness("quota-other");

    await prisma.agentRun.createMany({
      data: Array.from({ length: DRAFT_RUNS_PER_DAY }, () => ({
        businessId,
        kind: "gbp.post_drafts",
        status: "SUCCEEDED" as const,
      })),
    });

    expect(await canDraftPostsWithAi(businessId)).toBe(false);
    expect(await canDraftPostsWithAi(other)).toBe(true);
  });
});
