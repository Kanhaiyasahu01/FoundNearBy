import { describeWithTestDatabase } from "@tests/helpers/test-database";

// The real local provider (in-process mock posts) with a switchable capability
// answer; the apply/verify jobs, actions store and Postgres are real.
let postMedia: "supported" | "unsupported" = "supported";
jest.mock("@/server/channels/gbp/factory", () => {
  const { LocalGbpProvider } = jest.requireActual(
    "@/server/channels/gbp/local/provider"
  );
  const provider = new LocalGbpProvider();
  const real = provider.capabilities();
  return {
    getGbpProvider: () =>
      Object.assign(Object.create(provider), {
        capabilities: () => ({ ...real, postMedia }),
      }),
  };
});

const run = `pi_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };
const PHOTO = "https://res.cloudinary.com/demo/image/upload/menu.jpg";

describeWithTestDatabase("post apply with a photo (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];

  async function seedApprovedPost(label: string, imageUrl: string | null) {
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
        payload: { summary: "Fresh menu", topicType: "STANDARD" },
        approvedPayload: {
          summary: "Fresh menu",
          callToActionUrl: null,
          topicType: "STANDARD",
          imageUrl,
        },
        approvedAt: new Date(),
      },
      select: { id: true },
    });
    jobKeys.push(`gbp.post.verify:${action.id}:1`);
    return action.id;
  }

  beforeEach(() => {
    postMedia = "supported";
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("sends the approved photo and verifies only when the read-back shows one", async () => {
    const { handleGbpPostApply, handleGbpPostVerify } = await import(
      "@/server/posts/jobs"
    );
    const { prisma } = await import("@/lib/prisma");
    const actionId = await seedApprovedPost("photo", PHOTO);

    await handleGbpPostApply({ actionId }, ctx);
    const submitted = await prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, approvedPayload: true },
    });
    expect(submitted.status).toBe("SUBMITTED");
    expect(submitted.approvedPayload).toMatchObject({ imageUrl: PHOTO });

    await handleGbpPostVerify({ actionId });
    expect(
      (await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true } }))
        .status
    ).toBe("VERIFIED");
  });

  it("still posts text-only drafts, with no photo claimed", async () => {
    const { handleGbpPostApply, handleGbpPostVerify } = await import(
      "@/server/posts/jobs"
    );
    const { prisma } = await import("@/lib/prisma");
    const actionId = await seedApprovedPost("plain", null);

    await handleGbpPostApply({ actionId }, ctx);
    await handleGbpPostVerify({ actionId });
    expect(
      (await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true } }))
        .status
    ).toBe("VERIFIED");
  });

  it("fails the action instead of posting text alone when the backend cannot attach photos", async () => {
    const { handleGbpPostApply } = await import("@/server/posts/jobs");
    const { prisma } = await import("@/lib/prisma");
    const actionId = await seedApprovedPost("nomedia", PHOTO);
    postMedia = "unsupported";

    await handleGbpPostApply({ actionId }, ctx);
    const row = await prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, lastError: true },
    });
    expect(row.status).toBe("FAILED");
    expect(row.lastError).toMatch(/photos/);
  });
});
