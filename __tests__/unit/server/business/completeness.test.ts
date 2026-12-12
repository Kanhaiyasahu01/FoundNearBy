import type { BusinessSnapshot } from "@/server/business/access";
import { computeCompleteness } from "@/server/business/completeness";

function business(overrides: Partial<BusinessSnapshot> = {}): BusinessSnapshot {
  return {
    id: "b1",
    name: "Sharma Hair Studio",
    category: "Salon & Beauty Parlour",
    type: "STOREFRONT",
    description: null,
    website: null,
    onboardingStatus: "STARTER_COMPLETE",
    location: {
      id: "l1",
      city: "Pune",
      locality: null,
      state: null,
      postalCode: null,
      address: null,
      phone: "+919876543210",
      whatsapp: null,
      email: null,
      regularHours: null,
      channels: [],
    },
    services: [{ id: "s1", name: "Haircut" }],
    ...overrides,
  };
}

describe("computeCompleteness", () => {
  it("scores the starter at 60 and ranks the biggest gains first", () => {
    const { percent, missing } = computeCompleteness(business());
    expect(percent).toBe(60);
    expect(missing.map((item) => item.key)).toEqual([
      "google",
      "description",
      "website",
      "address",
      "email",
    ]);
    // Boosters add up to exactly the remaining 40 points.
    expect(missing.reduce((sum, item) => sum + item.points, 0)).toBe(40);
  });

  it("offers Connect only when a provider is available", () => {
    const withConnect = computeCompleteness(business(), {
      googleConnectAvailable: true,
    });
    expect(withConnect.missing[0]).toMatchObject({
      key: "google",
      href: "/connect-google",
    });

    const without = computeCompleteness(business());
    expect(without.missing[0]).toMatchObject({ key: "google", href: "/business" });
  });

  it("counts a pasted link as done only while Connect is not offered", () => {
    const linked = business({
      location: {
        ...business().location!,
        channels: [
          {
            channel: "GOOGLE_BUSINESS_PROFILE",
            status: "DISCOVERED",
            url: "https://maps.google.com/x",
            externalId: null,
          },
        ],
      },
    });
    expect(computeCompleteness(linked).percent).toBe(70);
    expect(
      computeCompleteness(linked, { googleConnectAvailable: true }).percent
    ).toBe(60);
  });

  it("counts a connected profile and skips the address for service-area businesses", () => {
    const connected = business({
      type: "SERVICE_AREA",
      location: {
        ...business().location!,
        channels: [
          {
            channel: "GOOGLE_BUSINESS_PROFILE",
            status: "CONNECTED",
            url: null,
            externalId: "sandbox:locations/1",
          },
        ],
      },
    });
    const { percent, missing } = computeCompleteness(connected, {
      googleConnectAvailable: true,
    });
    expect(percent).toBe(60 + 10 + 8);
    expect(missing.map((item) => item.key)).not.toContain("address");
    expect(missing.map((item) => item.key)).not.toContain("google");
  });
});
