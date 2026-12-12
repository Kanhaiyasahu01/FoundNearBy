import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * Saving the profile of a listing connected to Google (ADR 0031) against a real database: only
 * the fields FoundNearBy owns are written. Google's name, description, website, phone, hours and
 * address are untouched, so the next sync is the only thing that changes them.
 */
describeWithTestDatabase("saving a Google-connected profile (real database)", () => {
  const run = `cp_${Date.now().toString(36)}`;
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: "Name from Google",
            category: "Pharmacy",
            type: "STOREFRONT",
            description: "d".repeat(700), // longer than the profile form allows
            website: "https://google.example",
            services: { create: [{ name: "Haircut", sortOrder: 0 }, { name: "Hair spa", sortOrder: 1 }] },
            locations: {
              create: {
                city: "Pune",
                state: "MH",
                address: "12 MG Road",
                isPrimary: true,
                phone: "+919876543210",
                regularHours: { periods: [] },
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    source: "IMPORTED",
                    externalId: `google:locations/${run}_${label}`,
                  },
                },
              },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("writes the category label, type, WhatsApp, email and services, and nothing Google owns", async () => {
    const { loadBusinessSnapshot } = await import("@/server/business/access");
    const { saveOwnerProfileFields } = await import("@/server/business/onboarding");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("save");
    const snapshot = (await loadBusinessSnapshot(businessId))!;

    await saveOwnerProfileFields(
      { ...snapshot, location: snapshot.location! },
      {
        category: "Medical store",
        type: "STOREFRONT",
        whatsapp: "+919000000001",
        email: "owner@example.in",
        services: ["Haircut", "Facial"],
      }
    );

    const after = await prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: {
        name: true,
        category: true,
        description: true,
        website: true,
        services: { orderBy: { sortOrder: "asc" }, select: { name: true } },
        locations: { select: { phone: true, whatsapp: true, email: true, address: true, state: true, regularHours: true } },
      },
    });
    // Owner-owned fields changed.
    expect(after.category).toBe("Medical store");
    expect(after.services.map((s) => s.name)).toEqual(["Haircut", "Facial"]);
    expect(after.locations[0]).toMatchObject({ whatsapp: "+919000000001", email: "owner@example.in" });
    // Google's fields are exactly as the sync left them.
    expect(after.name).toBe("Name from Google");
    expect(after.description).toBe("d".repeat(700));
    expect(after.website).toBe("https://google.example");
    expect(after.locations[0]).toMatchObject({
      phone: "+919876543210",
      address: "12 MG Road",
      state: "MH",
      regularHours: { periods: [] },
    });
  });
});
