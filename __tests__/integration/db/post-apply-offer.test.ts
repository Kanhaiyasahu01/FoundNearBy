import { describeWithTestDatabase } from "@tests/helpers/test-database";

// The real local provider (in-process mock posts) with a switchable capability
// answer; the apply/verify jobs, actions store and Postgres are real.
let postEvents: "supported" | "unsupported" = "supported";
jest.mock("@/server/channels/gbp/factory", () => {
  const { LocalGbpProvider } = jest.requireActual(
    "@/server/channels/gbp/local/provider"
  );
  const provider = new LocalGbpProvider();
  const real = provider.capabilities();
  return {
    getGbpProvider: () =>
      Object.assign(Object.create(provider), {
        capabilities: () => ({ ...real, postEvents }),
      }),
  };
});

const run = `po_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };

const OFFER = {
  summary: "Get 10% off with code DIWALI10 this week.",
  callToActionUrl: null,
  topicType: "OFFER",
  event: {
    title: "Diwali sale",
    startDate: "2026-11-20",
    startTime: null,
    endDate: "2026-11-22",
    endTime: null,
  },
  offer: { couponCode: "DIWALI10", redeemUrl: null, terms: null },
  imageUrl: null,
};

describeWithTestDatabase("offer and event posts (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];

  async function seed(label: string, approvedPayload: object) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Cafe",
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
            recommendations: {
              create: {
                key: `post.${label}`,
                title: "Post",
                detail: "Post",
                severity: "INFO",
                evidenceLevel: "CANONICAL",
              },
            },
          },
        },
      },
      select: {
        id: true,
        businesses: {
          select: { id: true, recommendations: { select: { id: true } } },
        },
      },
    });
    orgIds.push(org.id);
    const business = org.businesses[0];
    const action = await prisma.action.create({
      data: {
        businessId: business.id,
        recommendationId: business.recommendations[0].id,
        type: "GBP_LOCAL_POST",
        channel: "GOOGLE_BUSINESS_PROFILE",
        externalRef: `local:locations/${run}-${label}`,
        idempotencyKey: `${run}:${label}`,
        status: "APPROVED",
        payload: approvedPayload,
        approvedPayload,
        approvedAt: new Date(),
      },
      select: { id: true },
    });
    jobKeys.push(`gbp.post.verify:${action.id}:1`);
    return { actionId: action.id, businessId: business.id };
  }

  beforeEach(() => {
    postEvents = "supported";
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("posts an offer with its dates and verifies it from the read-back", async () => {
    const { handleGbpPostApply, handleGbpPostVerify } = await import(
      "@/server/posts/jobs"
    );
    const { prisma } = await import("@/lib/prisma");
    const { actionId } = await seed("offer", OFFER);

    await handleGbpPostApply({ actionId }, ctx);
    expect(
      (await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true } }))
        .status
    ).toBe("SUBMITTED");

    await handleGbpPostVerify({ actionId });
    expect(
      (await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true } }))
        .status
    ).toBe("VERIFIED");
  });

  it("fails the action instead of posting a plain update when events are unsupported", async () => {
    const { handleGbpPostApply } = await import("@/server/posts/jobs");
    const { prisma } = await import("@/lib/prisma");
    const { actionId } = await seed("noevents", OFFER);
    postEvents = "unsupported";

    await handleGbpPostApply({ actionId }, ctx);
    const row = await prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, lastError: true },
    });
    expect(row.status).toBe("FAILED");
    expect(row.lastError).toMatch(/offer or event/);
  });

  it("opens the same draft when a review is shared twice (tenant-scoped batch key)", async () => {
    const { createPostActions, findPostActionIdByBatch } = await import(
      "@/server/posts/series-store"
    );
    const { localPostPayloadSchema } = await import("@/server/posts/payload");
    const { businessId } = await seed("review", OFFER);
    const { prisma } = await import("@/lib/prisma");
    const business = await prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: { id: true },
    });

    const batch = `review-${run}`;
    expect(await findPostActionIdByBatch(business.id, batch)).toBeNull();
    const payload = localPostPayloadSchema.parse({
      summary: "“Great place”\n\n— Priya, 5★ Google review",
      topicType: "STANDARD",
    });
    const [id] = await createPostActions({
      businessId: business.id,
      externalRef: `local:locations/${run}-review`,
      title: "Publish Google post",
      batch,
      payloads: [payload],
    });
    expect(await findPostActionIdByBatch(business.id, batch)).toBe(id);
    // Another tenant's id never matches this batch.
    expect(await findPostActionIdByBatch("other-business", batch)).toBeNull();
  });
});
