import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * "Keep this change" (ADR 0028) against a real database: Google's new value is
 * copied into the owner's own profile, the change is marked seen, a profile
 * check is queued, and nothing crosses between businesses. No Google involved.
 */
const queueGbpCheck = jest.fn();
jest.mock("@/server/actions/gbp-schedule", () => ({
  queueGbpCheck: (...args: unknown[]) => queueGbpCheck(...args),
}));

describeWithTestDatabase("keep a change made on Google (real database)", () => {
  const run = `kc_${Date.now().toString(36)}`;
  const orgIds: string[] = [];
  let seq = 0;

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            description: "Our old description",
            website: "https://old.example",
            locations: { create: { city: "Pune", isPrimary: true, phone: "+919000000000" } },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  async function addChange(
    businessId: string,
    field: string,
    after: string | null,
    options: { source?: "FOUNDNEARBY" | "OUTSIDE"; status?: "OPEN" | "ACKNOWLEDGED" } = {}
  ) {
    const { prisma } = await import("@/lib/prisma");
    seq += 1;
    return prisma.listingChange.create({
      data: {
        businessId,
        externalId: `sandbox:locations/${run}`,
        field,
        before: "before",
        after,
        source: options.source ?? "OUTSIDE",
        status: options.status ?? "OPEN",
        idempotencyKey: `${run}:${seq}`,
      },
      select: { id: true },
    });
  }

  async function profileOf(businessId: string) {
    const { prisma } = await import("@/lib/prisma");
    const business = await prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: {
        description: true,
        website: true,
        locations: { where: { isPrimary: true }, select: { phone: true } },
      },
    });
    return {
      description: business.description,
      website: business.website,
      phone: business.locations[0].phone,
    };
  }

  async function statusOf(id: string) {
    const { prisma } = await import("@/lib/prisma");
    return (await prisma.listingChange.findUniqueOrThrow({ where: { id }, select: { status: true } }))
      .status;
  }

  beforeEach(() => queueGbpCheck.mockReset());
  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("copies Google's new phone, website and description into the profile and marks each seen", async () => {
    const { keepListingChange } = await import("@/server/guard/keep");
    const businessId = await seedBusiness("keep");
    const phone = await addChange(businessId, "phone", "+91 98765 43210");
    const website = await addChange(businessId, "website", "https://www.new.example/");
    const description = await addChange(businessId, "description", "Our new description.");

    expect(await keepListingChange(businessId, phone.id)).toEqual({ ok: true });
    expect(await keepListingChange(businessId, website.id)).toEqual({ ok: true });
    expect(await keepListingChange(businessId, description.id)).toEqual({ ok: true });

    expect(await profileOf(businessId)).toEqual({
      phone: "+919876543210",
      website: "https://www.new.example/",
      description: "Our new description.",
    });
    expect(await statusOf(phone.id)).toBe("ACKNOWLEDGED");
    expect(await statusOf(website.id)).toBe("ACKNOWLEDGED");
    // A profile check is queued so a waiting "put the old value back" suggestion closes.
    expect(queueGbpCheck).toHaveBeenCalledWith(businessId);
  });

  it("refuses an emptied field and leaves the profile and the change alone", async () => {
    const { keepListingChange } = await import("@/server/guard/keep");
    const businessId = await seedBusiness("empty");
    const change = await addChange(businessId, "phone", null);

    const result = await keepListingChange(businessId, change.id);

    expect(result.ok).toBe(false);
    expect((await profileOf(businessId)).phone).toBe("+919000000000");
    expect(await statusOf(change.id)).toBe("OPEN");
    expect(queueGbpCheck).not.toHaveBeenCalled();
  });

  it("refuses fields it cannot copy (hours, name) and a description longer than the profile allows", async () => {
    const { keepListingChange } = await import("@/server/guard/keep");
    const businessId = await seedBusiness("limits");
    const hours = await addChange(businessId, "hours", "Mon 9:00-18:00");
    const title = await addChange(businessId, "title", "New Name");
    const long = await addChange(businessId, "description", "x".repeat(601));

    for (const change of [hours, title, long]) {
      expect((await keepListingChange(businessId, change.id)).ok).toBe(false);
      expect(await statusOf(change.id)).toBe("OPEN");
    }
    expect((await profileOf(businessId)).description).toBe("Our old description");
  });

  it("never touches another business: its change id is simply not found", async () => {
    const { keepListingChange } = await import("@/server/guard/keep");
    const mine = await seedBusiness("mine");
    const theirs = await seedBusiness("theirs");
    const foreign = await addChange(theirs, "website", "https://hijack.example");

    const result = await keepListingChange(mine, foreign.id);

    expect(result.ok).toBe(false);
    expect((await profileOf(mine)).website).toBe("https://old.example");
    expect((await profileOf(theirs)).website).toBe("https://old.example");
    expect(await statusOf(foreign.id)).toBe("OPEN");
  });

  it("only keeps an open change made outside FoundNearBy, and only once", async () => {
    const { keepListingChange } = await import("@/server/guard/keep");
    const businessId = await seedBusiness("once");
    const ours = await addChange(businessId, "website", "https://ours.example", { source: "FOUNDNEARBY" });
    const seen = await addChange(businessId, "phone", "+91 98765 43210", { status: "ACKNOWLEDGED" });
    const fresh = await addChange(businessId, "description", "Fresh text.");

    expect((await keepListingChange(businessId, ours.id)).ok).toBe(false);
    expect((await keepListingChange(businessId, seen.id)).ok).toBe(false);
    expect((await keepListingChange(businessId, fresh.id)).ok).toBe(true);
    expect((await keepListingChange(businessId, fresh.id)).ok).toBe(false);
    expect((await profileOf(businessId)).website).toBe("https://old.example");
  });
});
