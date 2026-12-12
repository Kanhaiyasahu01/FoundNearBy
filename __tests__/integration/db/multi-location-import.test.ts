import { describeWithTestDatabase } from "@tests/helpers/test-database";
import type { Workspace } from "@/server/business/access";
import type { GbpLocation } from "@/server/channels/gbp/types";

/**
 * F1 / ADR 0024 against a real database: importing a Google account with three
 * locations creates three separate businesses with no cross-leak, and a listing
 * already added is skipped, not duplicated. Runs only against a `*_test`
 * database (see docs/getting-started.md#tests).
 */
describeWithTestDatabase("multi-location import (real database)", () => {
  const run = `ml_${Date.now().toString(36)}`;
  const orgIds: string[] = [];

  function listing(n: number): GbpLocation {
    return {
      resourceName: `locations/${run}${n}`,
      accountName: "accounts/1",
      title: `${run} Studio ${n}`,
      primaryCategory: "Hair salon",
    categories: { primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" }, additional: [] },
      address: {
        lines: [`${n} MG Road`],
        locality: "Pune",
        region: "Maharashtra",
        postalCode: "411001",
      },
      primaryPhone: `098765 4321${n}`,
      websiteUri: null,
      description: null,
      regularHours: null,
      serviceAreaPlaces: [],
      serviceNames: [`Service ${n}`],
      predefinedServiceNames: [],
      canModifyServices: null,
      unreviewedGoogleUpdates: [],
      verification: "verified",
      placeId: `place_${run}_${n}`,
    };
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("creates three isolated businesses, then skips a listing already added", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { planBulkImport } = await import("@/server/business/gbp-bulk-plan");
    const { importReadyLocations } = await import("@/server/business/gbp-bulk-import");
    const { findLocationsLinkedInOrganization } = await import("@/server/business/gbp-linking");
    const { loadLocationsOverview } = await import("@/server/business/overview");

    const org = await prisma.organization.create({
      data: { name: `${run}-placeholder` },
      select: { id: true },
    });
    orgIds.push(org.id);
    const workspace = {
      organizationId: org.id,
      business: null,
      businesses: [],
    } as unknown as Workspace;

    const locations = [listing(1), listing(2), listing(3)];
    const plan = planBulkImport({
      selected: locations,
      ownLinked: new Set(),
      linkedElsewhere: new Set(),
      slots: 50,
    });
    expect(plan.ready).toHaveLength(3);

    const result = await importReadyLocations(workspace, "google", plan.ready);
    expect(result.created).toHaveLength(3);
    expect(result.raced).toBe(0);

    // Three businesses, each with its own location and its own Google link.
    const businesses = await prisma.business.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        locations: {
          select: { phone: true, channels: { select: { externalId: true } } },
        },
      },
    });
    expect(businesses).toHaveLength(3);
    for (const [index, business] of businesses.entries()) {
      expect(business.locations).toHaveLength(1);
      expect(business.locations[0].channels.map((c) => c.externalId)).toEqual([
        `google:${locations[index].resourceName}`,
      ]);
    }
    expect(new Set(businesses.map((b) => b.locations[0].phone)).size).toBe(3);

    // The organization is named after the FIRST business only, not renamed per import.
    const orgRow = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
      select: { name: true },
    });
    expect(orgRow.name).toBe(businesses[0].name);

    // Work seeded on business 1 shows up for business 1 only.
    const [first, second, third] = businesses;
    const recommendation = await prisma.recommendation.create({
      data: {
        businessId: first.id,
        key: `${run}-rec`,
        title: "t",
        detail: "d",
        severity: "LOW",
        evidenceLevel: "CANONICAL",
      },
      select: { id: true },
    });
    await prisma.action.create({
      data: {
        businessId: first.id,
        recommendationId: recommendation.id,
        type: "GBP_REVIEW_REPLY",
        channel: "GOOGLE_BUSINESS_PROFILE",
        idempotencyKey: `${run}-action`,
        externalRef: `google:${locations[0].resourceName}`,
        payload: {},
      },
    });
    await prisma.review.create({
      data: {
        businessId: first.id,
        reviewId: `${run}-review`,
        reviewName: `${locations[0].resourceName}/reviews/${run}`,
        starRating: 5,
        reviewedAt: new Date(),
      },
    });
    const overview = await loadLocationsOverview([first.id, second.id, third.id]);
    expect(overview.get(first.id)).toMatchObject({
      awaitingApproval: 1,
      unansweredReviews: 1,
      google: "verified",
    });
    for (const other of [second, third]) {
      expect(overview.get(other.id)).toMatchObject({
        awaitingApproval: 0,
        unansweredReviews: 0,
      });
    }

    // Offering listing 2 again: the picker sees it as already added, the plan skips it.
    const own = await findLocationsLinkedInOrganization({
      organizationId: org.id,
      provider: "google",
      resourceNames: [locations[1].resourceName],
    });
    expect(own.get(locations[1].resourceName)?.businessId).toBe(second.id);
    const again = planBulkImport({
      selected: [locations[1]],
      ownLinked: new Set(own.keys()),
      linkedElsewhere: new Set(),
      slots: 47,
    });
    expect(again.ready).toHaveLength(0);
    expect(again.alreadyAdded).toBe(1);

    // Even if a stale plan tried to import it anyway, the database refuses a duplicate.
    const rerun = await importReadyLocations(
      { ...workspace, businesses: businesses.map((b) => ({ ...b, category: "", onboardingStatus: "STARTER_COMPLETE" })) } as unknown as Workspace,
      "google",
      [{ location: locations[1], profile: plan.ready[1].profile }]
    );
    expect(rerun.created).toHaveLength(0);
    expect(rerun.raced).toBe(1);
    expect(await prisma.business.count({ where: { organizationId: org.id } })).toBe(3);
  });
});
