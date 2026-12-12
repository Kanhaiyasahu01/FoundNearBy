import { describeWithTestDatabase } from "@tests/helpers/test-database";

const run = `rl_${Date.now().toString(36)}`;

describeWithTestDatabase("activity report (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: { name: `${run}-${label}`, category: "Salon", type: "STOREFRONT" },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  async function seedAction(
    businessId: string,
    n: number,
    over: {
      type: "GBP_REVIEW_REPLY" | "GBP_LOCAL_POST";
      status: "VERIFIED" | "SUBMITTED" | "AWAITING_APPROVAL";
      autoApproved?: boolean;
      createdAt?: Date;
    }
  ) {
    const { prisma } = await import("@/lib/prisma");
    const key = `${run}:${businessId}:${n}`;
    const rec = await prisma.recommendation.create({
      data: {
        businessId,
        key,
        title: "t",
        detail: "d",
        severity: "LOW",
        evidenceLevel: "CANONICAL",
      },
      select: { id: true },
    });
    await prisma.action.create({
      data: {
        businessId,
        recommendationId: rec.id,
        type: over.type,
        channel: "GOOGLE_BUSINESS_PROFILE",
        status: over.status,
        autoApproved: over.autoApproved ?? false,
        idempotencyKey: key,
        externalRef: "local:locations/1",
        payload: {},
        createdAt: over.createdAt,
      },
    });
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("aggregates in the database, scoped to the business and the window", async () => {
    const { loadActivityReport } = await import("@/server/reports/load");
    const mine = await seedBusiness("mine");
    const theirs = await seedBusiness("theirs");
    const old = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);

    await seedAction(mine, 1, { type: "GBP_REVIEW_REPLY", status: "VERIFIED", autoApproved: true });
    await seedAction(mine, 2, { type: "GBP_REVIEW_REPLY", status: "VERIFIED" });
    await seedAction(mine, 3, { type: "GBP_LOCAL_POST", status: "SUBMITTED" });
    await seedAction(mine, 4, { type: "GBP_LOCAL_POST", status: "AWAITING_APPROVAL" });
    // Outside the 7-day window, and another tenant: neither may count.
    await seedAction(mine, 5, { type: "GBP_REVIEW_REPLY", status: "VERIFIED", createdAt: old });
    await seedAction(theirs, 6, { type: "GBP_REVIEW_REPLY", status: "VERIFIED" });

    const { reportSince } = await import("@/server/reports/model");
    const week = await loadActivityReport(mine, reportSince(7));
    const replies = week.lines.find((l) => l.key === "replies");
    const posts = week.lines.find((l) => l.key === "posts");
    expect(replies?.confirmed).toBe(2);
    expect(posts).toMatchObject({ sent: 1, waiting: 1 });
    expect(week.autoApproved).toBe(1);
    expect(week.ownerApproved).toBe(2); // one confirmed reply + one sent post

    const month = await loadActivityReport(mine, reportSince(28));
    expect(month.lines.find((l) => l.key === "replies")?.confirmed).toBe(3);
  });
});
