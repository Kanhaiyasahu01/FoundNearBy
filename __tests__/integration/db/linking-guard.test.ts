import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * Proves the database itself enforces "one Google listing, one workspace", not
 * just the application check. Runs only against a `*_test` database, e.g.:
 *
 *   DATABASE_URL=postgresql://.../foundnearby_test npm run test:integration
 *
 * (apply migrations to that database first with `prisma migrate deploy`).
 */
describeWithTestDatabase("ChannelProfile listing guard (real database)", () => {
  const run = `it_${Date.now().toString(36)}`;
  const externalId = `google:locations/${run}`;
  const orgIds: string[] = [];

  /** One organization with a business, a primary location, and its id. */
  async function seedLocation(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            locations: { create: { city: "Pune", isPrimary: true } },
          },
        },
      },
      select: {
        id: true,
        businesses: { select: { locations: { select: { id: true } } } },
      },
    });
    orgIds.push(org.id);
    return { organizationId: org.id, locationId: org.businesses[0].locations[0].id };
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("lets only one location hold a listing, and reports the other as linked elsewhere", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { findLocationsLinkedElsewhere } = await import("@/server/business/gbp-linking");
    const first = await seedLocation("a");
    const second = await seedLocation("b");

    await prisma.channelProfile.create({
      data: {
        locationId: first.locationId,
        channel: "GOOGLE_BUSINESS_PROFILE",
        status: "CONNECTED",
        source: "IMPORTED",
        externalId,
      },
    });

    // The racing second import loses at the database, whatever the app checked before.
    await expect(
      prisma.channelProfile.create({
        data: {
          locationId: second.locationId,
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "CONNECTED",
          source: "IMPORTED",
          externalId,
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });

    const resource = `locations/${run}`;
    const seenBySecond = await findLocationsLinkedElsewhere({
      organizationId: second.organizationId,
      provider: "google",
      resourceNames: [resource],
    });
    const seenByFirst = await findLocationsLinkedElsewhere({
      organizationId: first.organizationId,
      provider: "google",
      resourceNames: [resource],
    });
    expect(seenBySecond.has(resource)).toBe(true);
    expect(seenByFirst.has(resource)).toBe(false);
  });

  it("still allows many locations with no external id (pasted links)", async () => {
    const { prisma } = await import("@/lib/prisma");
    const a = await seedLocation("c");
    const b = await seedLocation("d");

    await expect(
      Promise.all(
        [a, b].map((entry) =>
          prisma.channelProfile.create({
            data: {
              locationId: entry.locationId,
              channel: "GOOGLE_BUSINESS_PROFILE",
              status: "DISCOVERED",
              source: "OWNER_PROVIDED",
              url: "https://maps.google.com/?cid=1",
            },
          })
        )
      )
    ).resolves.toHaveLength(2);
  });
});
