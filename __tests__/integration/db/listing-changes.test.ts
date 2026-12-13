import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * The "Changes on Google" data (ADR 0028): the Home alert count, the history
 * list, and "Got it", all scoped to one business. No Google involved: change
 * rows are written directly, as the guard would record them.
 */
describeWithTestDatabase("listing changes screen data (real database)", () => {
  const run = `lc_${Date.now().toString(36)}`;
  const orgIds: string[] = [];
  let seq = 0;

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

  async function addChange(
    businessId: string,
    options: {
      field?: string;
      source?: "FOUNDNEARBY" | "OUTSIDE";
      status?: "OPEN" | "ACKNOWLEDGED";
      detectedAt?: Date;
    } = {}
  ) {
    const { prisma } = await import("@/lib/prisma");
    seq += 1;
    return prisma.listingChange.create({
      data: {
        businessId,
        externalId: `sandbox:locations/${run}`,
        field: options.field ?? "phone",
        before: "before",
        after: "after",
        source: options.source ?? "OUTSIDE",
        status: options.status ?? "OPEN",
        detectedAt: options.detectedAt ?? new Date(Date.now() - seq * 1000),
        idempotencyKey: `${run}:${seq}`,
      },
      select: { id: true },
    });
  }

  async function statusOf(id: string) {
    const { prisma } = await import("@/lib/prisma");
    return (await prisma.listingChange.findUniqueOrThrow({ where: { id }, select: { status: true } }))
      .status;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("counts only open changes made outside FoundNearBy", async () => {
    const { countOpenOutsideChanges } = await import("@/server/guard/changes");
    const businessId = await seedBusiness("count");
    await addChange(businessId);
    await addChange(businessId, { field: "website" });
    await addChange(businessId, { source: "FOUNDNEARBY" });
    await addChange(businessId, { status: "ACKNOWLEDGED" });

    const result = await countOpenOutsideChanges(businessId);

    expect(result.count).toBe(2);
    expect(result.newestAt).toBeInstanceOf(Date);
  });

  it("puts a 'Changes on your Google listing' row on the Home feed, and none when nothing is open", async () => {
    const { loadAttentionFeed } = await import("@/server/attention/feed");
    const quiet = await seedBusiness("quiet");
    await addChange(quiet, { source: "FOUNDNEARBY" });
    const loud = await seedBusiness("loud");
    await addChange(loud);
    await addChange(loud, { field: "title" });

    const quietFeed = await loadAttentionFeed(quiet);
    const loudFeed = await loadAttentionFeed(loud);

    expect(quietFeed.listingChangeCount).toBe(0);
    expect(quietFeed.items.some((i) => i.kind === "listing_changed")).toBe(false);
    expect(loudFeed.listingChangeCount).toBe(2);
    const item = loudFeed.items.find((i) => i.kind === "listing_changed");
    expect(item).toMatchObject({
      title: "2 changes on your Google profile",
      href: "/tools/changes",
    });
  });

  it("lists open changes first, then earlier ones newest first, with readable labels", async () => {
    const { listListingChanges } = await import("@/server/guard/changes");
    const businessId = await seedBusiness("list");
    const old = new Date(Date.now() - 3 * 86_400_000);
    const newer = new Date(Date.now() - 86_400_000);
    await addChange(businessId, { field: "website", status: "ACKNOWLEDGED", detectedAt: newer });
    await addChange(businessId, { field: "hours", detectedAt: old });
    await addChange(businessId, { field: "title", detectedAt: newer });

    const list = await listListingChanges(businessId);

    expect(list.map((c) => c.field)).toEqual(["title", "hours", "website"]);
    expect(list[0]).toMatchObject({ fieldLabel: "Business name", status: "OPEN" });
    expect(list[2]).toMatchObject({ fieldLabel: "Website", status: "ACKNOWLEDGED" });
  });

  it("skips a stored change whose field is not one the guard watches", async () => {
    const { listListingChanges } = await import("@/server/guard/changes");
    const businessId = await seedBusiness("unknown");
    await addChange(businessId, { field: "logo" });
    await addChange(businessId, { field: "phone" });

    expect((await listListingChanges(businessId)).map((c) => c.field)).toEqual(["phone"]);
  });

  it("'Got it' marks one change seen, and another business's id is simply not found", async () => {
    const { acknowledgeListingChange } = await import("@/server/guard/changes");
    const mine = await seedBusiness("ack-mine");
    const theirs = await seedBusiness("ack-theirs");
    const a = await addChange(mine);
    const b = await addChange(mine, { field: "website" });
    const foreign = await addChange(theirs);

    await acknowledgeListingChange(mine, a.id);
    await acknowledgeListingChange(mine, foreign.id);

    expect(await statusOf(a.id)).toBe("ACKNOWLEDGED");
    expect(await statusOf(b.id)).toBe("OPEN");
    expect(await statusOf(foreign.id)).toBe("OPEN");
  });

  it("'Got it, all' marks every open change of this business only", async () => {
    const { acknowledgeAllListingChanges } = await import("@/server/guard/changes");
    const mine = await seedBusiness("all-mine");
    const theirs = await seedBusiness("all-theirs");
    const a = await addChange(mine);
    const b = await addChange(mine, { field: "hours" });
    const foreign = await addChange(theirs);

    await acknowledgeAllListingChanges(mine);

    expect(await statusOf(a.id)).toBe("ACKNOWLEDGED");
    expect(await statusOf(b.id)).toBe("ACKNOWLEDGED");
    expect(await statusOf(foreign.id)).toBe("OPEN");
  });
});
