import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * "Disconnect and start over" against a real database: resetting one business removes it and
 * everything stored for it (location, Google link, services, reviews, jobs), leaves the other
 * business on the same account and the account itself untouched, and refuses a business from a
 * different account. Runs only against a `*_test` database (see docs/getting-started.md#tests).
 */
describeWithTestDatabase("business reset (real database)", () => {
  const run = `rs_${Date.now().toString(36)}`;
  const orgIds: string[] = [];

  async function seedBusiness(organizationId: string, label: string) {
    const { prisma } = await import("@/lib/prisma");
    const business = await prisma.business.create({
      data: {
        organizationId,
        name: `${run}-${label}`,
        category: "Pharmacy",
        type: "STOREFRONT",
        optimizationScan: { version: 1 },
        services: { create: [{ name: `${label} service` }] },
        reviews: {
          create: [{ reviewId: `${run}_${label}`, reviewName: `accounts/1/reviews/${run}_${label}`, starRating: 5, reviewedAt: new Date() }],
        },
        locations: {
          create: {
            city: "Jogipur",
            channels: { create: { channel: "GOOGLE_BUSINESS_PROFILE", status: "CONNECTED", externalId: `google:locations/${run}${label}` } },
          },
        },
      },
      select: { id: true },
    });
    await prisma.job.create({
      data: { type: "gbp.detect", payload: { businessId: business.id }, idempotencyKey: `${run}:${label}:${business.id}` },
    });
    return business.id;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { startsWith: run } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("deletes one business and all its data, keeps the other business and the account", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { resetBusiness } = await import("@/server/business/reset");

    const org = await prisma.organization.create({ data: { name: `${run}-org` }, select: { id: true } });
    orgIds.push(org.id);
    const target = await seedBusiness(org.id, "a");
    const other = await seedBusiness(org.id, "b");

    const result = await resetBusiness({ organizationId: org.id, businessId: target });
    expect(result).toEqual({ ok: true, othersRemain: true });

    // Gone: the business and every table that hangs off it, plus its jobs.
    expect(await prisma.business.count({ where: { id: target } })).toBe(0);
    expect(await prisma.location.count({ where: { businessId: target } })).toBe(0);
    expect(await prisma.channelProfile.count({ where: { externalId: `google:locations/${run}a` } })).toBe(0);
    expect(await prisma.service.count({ where: { businessId: target } })).toBe(0);
    expect(await prisma.review.count({ where: { businessId: target } })).toBe(0);
    expect(await prisma.job.count({ where: { payload: { path: ["businessId"], equals: target } } })).toBe(0);

    // Kept: the other business with all its data and its job, and the account.
    expect(await prisma.business.count({ where: { id: other } })).toBe(1);
    expect(await prisma.service.count({ where: { businessId: other } })).toBe(1);
    expect(await prisma.review.count({ where: { businessId: other } })).toBe(1);
    expect(await prisma.channelProfile.count({ where: { externalId: `google:locations/${run}b` } })).toBe(1);
    expect(await prisma.job.count({ where: { payload: { path: ["businessId"], equals: other } } })).toBe(1);
    expect(await prisma.organization.count({ where: { id: org.id } })).toBe(1);

    // The listing is free again: nothing holds its Google id any more.
    expect(await prisma.channelProfile.count({ where: { externalId: `google:locations/${run}a` } })).toBe(0);
  });

  it("reports that nothing else remains after the last business is reset", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { resetBusiness } = await import("@/server/business/reset");

    const org = await prisma.organization.create({ data: { name: `${run}-solo` }, select: { id: true } });
    orgIds.push(org.id);
    const only = await seedBusiness(org.id, "solo");

    expect(await resetBusiness({ organizationId: org.id, businessId: only })).toEqual({ ok: true, othersRemain: false });
    expect(await prisma.business.count({ where: { organizationId: org.id } })).toBe(0);
  });

  it("refuses a business that belongs to a different account and deletes nothing", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { resetBusiness } = await import("@/server/business/reset");

    const mine = await prisma.organization.create({ data: { name: `${run}-mine` }, select: { id: true } });
    const theirs = await prisma.organization.create({ data: { name: `${run}-theirs` }, select: { id: true } });
    orgIds.push(mine.id, theirs.id);
    const victim = await seedBusiness(theirs.id, "victim");

    expect(await resetBusiness({ organizationId: mine.id, businessId: victim })).toEqual({ ok: false, reason: "not_found" });
    expect(await prisma.business.count({ where: { id: victim } })).toBe(1);
    expect(await prisma.job.count({ where: { payload: { path: ["businessId"], equals: victim } } })).toBe(1);
  });
});
