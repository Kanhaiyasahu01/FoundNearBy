import { describeWithTestDatabase } from "@tests/helpers/test-database";
import type { GbpLocation } from "@/server/channels/gbp/types";

/**
 * The one-click import (ADR 0031) against a real database: a Google listing with NO phone, NO
 * services and a long description becomes a business the owner can enter the product with,
 * without typing anything, and nothing Google said is cut short.
 */
describeWithTestDatabase("one-click Google import (real database)", () => {
  const run = `gi_${Date.now().toString(36)}`;
  const orgIds: string[] = [];

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("creates a business from a sparse listing that passes the entry gate and keeps Google's text whole", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { saveImportedProfile } = await import("@/server/business/gbp-import");
    const { buildGoogleFirstProfile } = await import("@/server/business/gbp-first-profile");
    const { loadBusinessSnapshot } = await import("@/server/business/access");
    const { isStarterComplete } = await import("@/server/business/progress");

    const org = await prisma.organization.create({ data: { name: `${run}-org` }, select: { id: true } });
    orgIds.push(org.id);

    const longDescription = "A long description from Google. ".repeat(40);
    const location = {
      resourceName: `locations/${run}`,
      title: "Green Leaf Cafe",
      primaryCategory: "Cafe",
      address: { lines: ["5 Park Street"], locality: "Kolkata", region: "WB", postalCode: "700016" },
      serviceAreaPlaces: [],
      primaryPhone: null,
      websiteUri: null,
      description: longDescription,
      regularHours: null,
      serviceNames: [],
    } as unknown as GbpLocation;

    const { businessId } = await saveImportedProfile(
      { organizationId: org.id, business: null, businesses: [] },
      buildGoogleFirstProfile(location),
      { mode: "new-business", provider: "google", locationResourceName: location.resourceName }
    );

    const snapshot = await loadBusinessSnapshot(businessId);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.name).toBe("Green Leaf Cafe");
    expect(snapshot?.category).toBe("Cafe");
    expect(snapshot?.description).toBe(longDescription.trim());
    expect(snapshot?.services).toEqual([]);
    expect(snapshot?.location?.phone).toBeNull();
    expect(snapshot?.location?.city).toBe("Kolkata");
    // No phone, no services, yet the owner is not trapped in onboarding.
    expect(isStarterComplete(snapshot)).toBe(true);
  });
});
