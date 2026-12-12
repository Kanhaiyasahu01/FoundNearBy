import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { buildStoredScan, type ScanInputs } from "@/server/optimization/rules";

/**
 * "I've done this" against a real database: the re-check is a job SCHEDULED about 10 minutes later (never right away,
 * because Google cannot show the change sooner), only a fix that is really open and made on Google is accepted, one
 * request exists per fix, and a fix that now passes (or is a day old) is cleaned up after the next scan. Runs only
 * against a `*_test` database (see docs/getting-started.md#tests).
 */
describeWithTestDatabase("fix check (real database)", () => {
  const run = `fc_${Date.now().toString(36)}`;
  const orgIds: string[] = [];
  /** Every business made here: the scheduled re-check jobs name it only inside their payload, so they are removed by it. */
  const businessIds: string[] = [];
  const NOW = new Date("2026-11-26T10:00:00.000Z");

  /**
   * A verified, complete profile except the address (a fix the owner makes on Google) and no services (an in-app
   * fix). The phone is complete too: since ADR 0042 a missing phone is an in-app fix, not one made on Google.
   */
  const inputs: ScanInputs = {
    now: NOW,
    verification: "verified",
    businessType: "STOREFRONT",
    phone: "+919876543210",
    website: "https://shop.example",
    hasAddress: false,
    description:
      "Green Leaf Center is a family-run pharmacy and general store in Jogipur. We stock prescription medicines, health supplements, baby care products and daily essentials, and we deliver across Jogipur and nearby villages within the day. Our staff speak Hindi and English and are happy to help you read a prescription or choose the right product for your family. Visit us any day of the week for friendly advice and fair service you can trust every single time, with unhurried help for older customers and clear answers for every question you bring to the counter.",
    categoryWords: ["pharmacy"],
    locality: "Jogipur",
    hasPrimaryCategory: true,
    additionalCategories: 3,
    serviceCount: 0,
    attributeCount: 12,
    openDays: 7,
    photos: { total: 60, newestOwnerAt: new Date(NOW.getTime() - 3 * 86_400_000) },
    posts: { liveLast90: 12, newestAt: new Date(NOW.getTime() - 2 * 86_400_000) },
    reviews: { total: 20, averageRating: 4.8, replied: 20, unansweredOverSevenDays: 0, inLast90Days: 6 },
    automation: { autoReplyHighStars: true, autoPosts: true },
    customerActions: { current: 60, previous: 55 },
  };

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Pharmacy",
            type: "STOREFRONT",
            optimizationScan: JSON.parse(JSON.stringify(buildStoredScan(inputs, null))),
            optimizationScanAt: NOW,
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    businessIds.push(org.businesses[0].id);
    return org.businesses[0].id;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    // The job keys carry the business id (a generated id), not this run's label, so remove them by business. A job
    // left behind here (queued for ten minutes ahead) would show up in the job-operations tests.
    await prisma.job.deleteMany({ where: { OR: businessIds.map((id) => ({ payload: { path: ["businessId"], equals: id } })) } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("stores the request and schedules the check for ten minutes later, not now", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requestFixCheck } = await import("@/server/optimization/fix-check");
    const businessId = await seedBusiness("schedule");

    const result = await requestFixCheck({ businessId, ruleId: "address", now: NOW });

    expect(result).toEqual({ ok: true, checkAt: new Date(NOW.getTime() + 10 * 60_000) });
    const row = await prisma.fixCheck.findUnique({ where: { businessId_ruleId: { businessId, ruleId: "address" } } });
    expect(row?.checkAt.toISOString()).toBe("2026-11-26T10:10:00.000Z");

    const job = await prisma.job.findFirst({ where: { type: "gbp.detect", payload: { path: ["businessId"], equals: businessId } } });
    expect(job?.status).toBe("QUEUED");
    // Due in ten minutes: a worker polling for due jobs does not take it before then.
    expect(job?.runAt.toISOString()).toBe("2026-11-26T10:10:00.000Z");
  });

  it("keeps one request per fix when the owner taps again, moving the time forward", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requestFixCheck } = await import("@/server/optimization/fix-check");
    const businessId = await seedBusiness("again");

    await requestFixCheck({ businessId, ruleId: "address", now: NOW });
    await requestFixCheck({ businessId, ruleId: "address", now: new Date(NOW.getTime() + 15 * 60_000) });

    const rows = await prisma.fixCheck.findMany({ where: { businessId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].checkAt.toISOString()).toBe("2026-11-26T10:25:00.000Z");
  });

  it("refuses a fix that is not open, not made on Google, or not a real check, and stores nothing", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requestFixCheck } = await import("@/server/optimization/fix-check");
    const businessId = await seedBusiness("refuse");

    // "website" passes in this profile (not open); "services" is an in-app fix; the last is made up. The phone
    // would fail on another profile, but it is changed in the app (ADR 0042), so there is nothing to re-check.
    for (const ruleId of ["website", "services", "not_a_check"]) {
      expect(await requestFixCheck({ businessId, ruleId, now: NOW })).toEqual({ ok: false, error: "That fix cannot be re-checked this way." });
    }
    expect(await prisma.fixCheck.count({ where: { businessId } })).toBe(0);
    expect(await prisma.job.count({ where: { payload: { path: ["businessId"], equals: businessId } } })).toBe(0);
  });

  it("cleans up after a scan: a fix that now passes is dropped, one that still fails is kept", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requestFixCheck } = await import("@/server/optimization/fix-check");
    const { pruneFixChecksAfterScan } = await import("@/server/optimization/fix-check-store");
    const businessId = await seedBusiness("prune");
    await requestFixCheck({ businessId, ruleId: "address", now: NOW });
    // A second request for a check that will pass once the profile is fixed.
    await prisma.fixCheck.create({ data: { businessId, ruleId: "website", requestedAt: NOW, checkAt: NOW } });

    // The next scan: the address is still missing, the website passes.
    const scan = buildStoredScan(inputs, null);
    await pruneFixChecksAfterScan(businessId, scan);

    const left = await prisma.fixCheck.findMany({ where: { businessId }, select: { ruleId: true } });
    expect(left.map((row) => row.ruleId)).toEqual(["address"]);
  });

  it("a request is deleted with its business, and is private to it", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requestFixCheck } = await import("@/server/optimization/fix-check");
    const { loadFixCheckStates } = await import("@/server/optimization/fix-check-store");
    const mine = await seedBusiness("mine");
    const other = await seedBusiness("other");
    await requestFixCheck({ businessId: mine, ruleId: "address", now: NOW });

    expect(Object.keys(await loadFixCheckStates(mine, NOW.toISOString(), NOW))).toEqual(["address"]);
    expect(await loadFixCheckStates(other, NOW.toISOString(), NOW)).toEqual({});

    await prisma.business.delete({ where: { id: mine } });
    expect(await prisma.fixCheck.count({ where: { businessId: mine } })).toBe(0);
  });
});
