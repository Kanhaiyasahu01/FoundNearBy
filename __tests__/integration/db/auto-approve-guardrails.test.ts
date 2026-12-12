import { describeWithTestDatabase } from "@tests/helpers/test-database";

// Nothing is faked: policy, guardrails and Postgres are real. This proves the
// category rules also hold for unattended (auto-approved) sends.
const run = `aag_${Date.now().toString(36)}`;

describeWithTestDatabase("auto-approve with category guardrails (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];

  async function seedReply(
    label: string,
    category: string,
    reply: string,
    reviewerDisplayName: string
  ) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category,
            type: "STOREFRONT",
            automationPolicy: { GBP_REVIEW_REPLY: "AUTO_APPROVE" },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    const businessId = org.businesses[0].id;

    const rec = await prisma.recommendation.create({
      data: {
        businessId,
        key: `${run}-${label}`,
        title: "Reply to a review",
        detail: "d",
        severity: "MEDIUM",
        status: "OPEN",
        evidenceLevel: "CANONICAL",
      },
    });
    const action = await prisma.action.create({
      data: {
        businessId,
        recommendationId: rec.id,
        type: "GBP_REVIEW_REPLY",
        channel: "GOOGLE_BUSINESS_PROFILE",
        status: "AWAITING_APPROVAL",
        idempotencyKey: `${run}-${label}`,
        externalRef: "local:locations/x/reviews/r1",
        payload: {
          reviewName: "locations/x/reviews/r1",
          reviewId: "r1",
          starRating: 5,
          reviewComment: "Great service",
          reviewerDisplayName,
          reply,
          proposedBy: "agent",
        },
      },
      select: { id: true },
    });
    return { businessId, actionId: action.id };
  }

  async function runAutoApprove(businessId: string, actionId: string) {
    const { maybeAutoApproveActions } = await import("@/server/automation/auto-approve");
    const result = await maybeAutoApproveActions(businessId, [actionId]);
    jobKeys.push(`gbp.review.apply:${actionId}:0`);
    return result;
  }

  async function statusOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, autoApproved: true },
    });
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("sends the same warm reply for a salon but holds it for a pharmacy that names the reviewer", async () => {
    const reply = "Thank you Priya for the kind words!";
    const salon = await seedReply("salon", "Hair salon", reply, "Priya Sharma");
    const pharmacy = await seedReply("pharmacy", "Pharmacy", reply, "Priya Sharma");

    expect((await runAutoApprove(salon.businessId, salon.actionId)).approved).toBe(1);
    expect((await runAutoApprove(pharmacy.businessId, pharmacy.actionId)).approved).toBe(0);

    expect(await statusOf(salon.actionId)).toEqual({
      status: "APPROVED",
      autoApproved: true,
    });
    // Stays in the owner's inbox for a human to edit.
    expect(await statusOf(pharmacy.actionId)).toEqual({
      status: "AWAITING_APPROVAL",
      autoApproved: false,
    });
  });

  it("still auto-sends a general thank-you for a pharmacy", async () => {
    const pharmacy = await seedReply(
      "pharmacy-ok",
      "Pharmacy",
      "Thank you for the kind words. Please call us if there is anything we can do.",
      "Priya Sharma"
    );
    expect((await runAutoApprove(pharmacy.businessId, pharmacy.actionId)).approved).toBe(1);
    expect((await statusOf(pharmacy.actionId)).status).toBe("APPROVED");
  });

  it("holds a law firm reply that confirms the reviewer was a client", async () => {
    const law = await seedReply(
      "law",
      "Law firm",
      "We are glad your case worked out, thank you for being our client.",
      "A Google user"
    );
    expect((await runAutoApprove(law.businessId, law.actionId)).approved).toBe(0);
    expect((await statusOf(law.actionId)).status).toBe("AWAITING_APPROVAL");
  });
});
