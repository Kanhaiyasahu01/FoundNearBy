import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * The inputs of the weekly update and monthly report, read from Postgres. The business has no Google
 * connection (or an unverified one), so Google's own numbers are "not shared", never invented.
 * "Now" is Wednesday 25 November 2026, so the weekly window is Mon 16 to Sun 22 Nov (India time)
 * and the monthly window is October 2026.
 */
const run = `ou_${Date.now().toString(36)}`;
const NOW = new Date("2026-11-25T10:00:00Z");

describeWithTestDatabase("owner update inputs (real database)", () => {
  const orgIds: string[] = [];
  let seq = 0;

  async function seedBusiness(label: string, channel?: { externalId: string; listingVerification: "UNVERIFIED" | "VERIFIED" }) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            ...(channel
              ? {
                  locations: {
                    create: {
                      city: "Pune",
                      isPrimary: true,
                      channels: {
                        create: {
                          channel: "GOOGLE_BUSINESS_PROFILE",
                          status: "CONNECTED",
                          externalId: channel.externalId,
                          listingVerification: channel.listingVerification,
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  async function seedAction(
    businessId: string,
    type: "GBP_REVIEW_REPLY" | "GBP_LOCAL_POST" | "GBP_MEDIA_CREATE" | "GBP_PROFILE_UPDATE" | "GBP_PLACE_ACTION_LINK",
    status: "VERIFIED" | "SUBMITTED" | "AWAITING_APPROVAL" | "FAILED" | "DISMISSED",
    submittedAt: Date | null
  ) {
    const { prisma } = await import("@/lib/prisma");
    seq += 1;
    const key = `${run}:${businessId}:${seq}`;
    const rec = await prisma.recommendation.create({
      data: { businessId, key, title: "t", detail: "d", severity: "LOW", evidenceLevel: "CANONICAL" },
      select: { id: true },
    });
    await prisma.action.create({
      data: {
        businessId,
        recommendationId: rec.id,
        type,
        channel: "GOOGLE_BUSINESS_PROFILE",
        status,
        idempotencyKey: key,
        externalRef: "local:locations/1",
        payload: {},
        submittedAt,
      },
    });
  }

  async function seedReview(businessId: string, n: number, stars: number | null, reviewedAt: Date, replied: boolean) {
    const { prisma } = await import("@/lib/prisma");
    await prisma.review.create({
      data: {
        businessId,
        reviewId: `${run}-r${n}-${businessId}`,
        reviewName: `locations/1/reviews/${run}-r${n}`,
        starRating: stars,
        reviewedAt,
        replyComment: replied ? "Thank you!" : null,
        repliedAt: replied ? reviewedAt : null,
      },
    });
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("counts work by when it was sent, for this business only, and counts what waits", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const mine = await seedBusiness("mine");
    const theirs = await seedBusiness("theirs");
    const inWeek = new Date("2026-11-18T09:00:00Z");

    await seedAction(mine, "GBP_REVIEW_REPLY", "VERIFIED", inWeek);
    await seedAction(mine, "GBP_REVIEW_REPLY", "SUBMITTED", inWeek);
    await seedAction(mine, "GBP_LOCAL_POST", "VERIFIED", inWeek);
    await seedAction(mine, "GBP_MEDIA_CREATE", "VERIFIED", inWeek);
    await seedAction(mine, "GBP_PROFILE_UPDATE", "VERIFIED", inWeek);
    await seedAction(mine, "GBP_PLACE_ACTION_LINK", "VERIFIED", inWeek);
    // Must not count: sent the week before, sent this week (not complete yet), failed, dismissed, never sent.
    await seedAction(mine, "GBP_REVIEW_REPLY", "VERIFIED", new Date("2026-11-12T09:00:00Z"));
    await seedAction(mine, "GBP_REVIEW_REPLY", "VERIFIED", new Date("2026-11-24T09:00:00Z"));
    await seedAction(mine, "GBP_REVIEW_REPLY", "FAILED", inWeek);
    await seedAction(mine, "GBP_REVIEW_REPLY", "DISMISSED", null);
    await seedAction(mine, "GBP_LOCAL_POST", "AWAITING_APPROVAL", null);
    await seedAction(mine, "GBP_LOCAL_POST", "AWAITING_APPROVAL", null);
    // Another tenant's work.
    await seedAction(theirs, "GBP_REVIEW_REPLY", "VERIFIED", inWeek);

    const loaded = await loadUpdateInput(mine, "weekly", NOW);
    expect(loaded).not.toBeNull();
    expect(loaded?.window.label).toBe("16 to 22 Nov 2026");
    expect(loaded?.timeZone).toBe("Asia/Kolkata");
    expect(loaded?.input.done).toEqual({ replies: 2, posts: 1, photos: 1, profile: 2 });
    expect(loaded?.input.waitingForOwner).toBe(2);
    // No Google connection: nothing is invented.
    expect(loaded?.input.performance).toBeNull();
    expect(loaded?.input.phrases).toBeNull();
    expect(loaded?.input.listingVerified).toBe(true);
  });

  it("uses the last complete month for the monthly report", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const id = await seedBusiness("month");
    await seedAction(id, "GBP_LOCAL_POST", "VERIFIED", new Date("2026-10-15T09:00:00Z"));
    await seedAction(id, "GBP_LOCAL_POST", "VERIFIED", new Date("2026-11-02T09:00:00Z"));
    const loaded = await loadUpdateInput(id, "monthly", NOW);
    expect(loaded?.window.label).toBe("October 2026");
    expect(loaded?.input.done.posts).toBe(1);
  });

  it("opens a named past month, counting only the work sent in that month", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const id = await seedBusiness("pastmonth");
    await seedAction(id, "GBP_LOCAL_POST", "VERIFIED", new Date("2026-08-15T09:00:00Z"));
    await seedAction(id, "GBP_LOCAL_POST", "VERIFIED", new Date("2026-08-20T09:00:00Z"));
    await seedAction(id, "GBP_LOCAL_POST", "VERIFIED", new Date("2026-09-10T09:00:00Z"));
    const august = await loadUpdateInput(id, "monthly", NOW, { year: 2026, month: 8 });
    expect(august?.window.label).toBe("August 2026");
    expect(august?.input.periodLabel).toBe("August 2026");
    expect(august?.input.done.posts).toBe(2);
    const september = await loadUpdateInput(id, "monthly", NOW, { year: 2026, month: 9 });
    expect(september?.window.label).toBe("September 2026");
    expect(september?.input.done.posts).toBe(1);
  });

  it("ignores a named month for the weekly update, which always covers the last complete week", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const id = await seedBusiness("weeklymonth");
    const plain = await loadUpdateInput(id, "weekly", NOW);
    const named = await loadUpdateInput(id, "weekly", NOW, { year: 2026, month: 3 });
    expect(named?.window.key).toBe(plain?.window.key);
  });

  it("reports reviews for the period, the average, and what still has no reply", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const id = await seedBusiness("reviews");
    await seedReview(id, 1, 5, new Date("2026-11-17T09:00:00Z"), true);
    await seedReview(id, 2, 3, new Date("2026-11-19T09:00:00Z"), false);
    await seedReview(id, 3, 4, new Date("2026-11-10T09:00:00Z"), false); // the week before
    await seedReview(id, 4, null, new Date("2026-11-18T09:00:00Z"), false); // no rating

    const reviews = (await loadUpdateInput(id, "weekly", NOW))?.input.reviews;
    expect(reviews?.newCount).toBe(3);
    expect(reviews?.average).toBe(4); // (5 + 3) / 2, the unrated one is not averaged
    expect(reviews?.previousAverage).toBe(4);
    expect(reviews?.unreplied).toBe(3);
    expect(reviews?.lowUnreplied).toBe(1); // only the 3-star one; the unrated one is not "low"
  });

  it("says nothing about reviews when none were ever synced", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const id = await seedBusiness("noreviews");
    expect((await loadUpdateInput(id, "weekly", NOW))?.input.reviews).toBeNull();
  });

  it("an unverified real listing gets the verify version and no Google reads", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    const { buildUpdate } = await import("@/server/updates/model");
    const id = await seedBusiness("unverified", { externalId: "google:locations/2", listingVerification: "UNVERIFIED" });
    const loaded = await loadUpdateInput(id, "weekly", NOW);
    expect(loaded?.input.listingVerified).toBe(false);
    expect(loaded?.input.performance).toBeNull();
    expect(buildUpdate(loaded!.input).cta.label).toBe("Verify on Google");
  });

  it("returns null for a business that does not exist", async () => {
    const { loadUpdateInput } = await import("@/server/updates/load");
    expect(await loadUpdateInput("does-not-exist", "weekly", NOW)).toBeNull();
  });
});
