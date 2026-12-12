/**
 * @jest-environment node
 */
import type { BusinessSnapshot } from "@/server/business/access";

const countAwaitingApproval = jest.fn();
const actionCount = jest.fn();
const getGbpProvider = jest.fn();

jest.mock("@/server/actions/store", () => ({
  countAwaitingApproval: (...args: unknown[]) => countAwaitingApproval(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    action: {
      count: (...args: unknown[]) => actionCount(...args),
    },
  },
}));

jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => getGbpProvider(),
}));

import { evaluateProfileHealth } from "@/server/health/profile-health";

function business(overrides: Partial<BusinessSnapshot> = {}): BusinessSnapshot {
  return {
    id: "b1",
    name: "Shop",
    category: "Salon",
    type: "STOREFRONT",
    description:
      "A full description that is long enough for the health description check to pass easily.",
    website: "https://example.com",
    onboardingStatus: "STARTER_COMPLETE",
    location: {
      id: "l1",
      city: "Pune",
      locality: null,
      state: null,
      postalCode: null,
      address: "1 Main",
      phone: "9876543210",
      whatsapp: null,
      email: null,
      regularHours: {
        periods: [
          {
            openDay: "MONDAY",
            closeDay: "MONDAY",
            openTime: { hours: 9, minutes: 0 },
            closeTime: { hours: 17, minutes: 0 },
          },
        ],
      },
      channels: [
        {
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "CONNECTED",
          url: null,
          externalId: "sandbox:locations/1",
        },
      ],
    },
    services: [
      { id: "s1", name: "Cut" },
      { id: "s2", name: "Color" },
      { id: "s3", name: "Wash" },
    ],
    ...overrides,
  };
}

describe("evaluateProfileHealth", () => {
  beforeEach(() => {
    countAwaitingApproval.mockReset();
    actionCount.mockReset();
    getGbpProvider.mockReset();
    countAwaitingApproval.mockResolvedValue(0);
    actionCount.mockResolvedValue(0);
    getGbpProvider.mockReturnValue({
      capabilities: () => ({ posts: "unsupported", media: "unsupported" }),
    });
  });

  it("scores 100 when core checks pass; posts/photos pass when capabilities allow", async () => {
    getGbpProvider.mockReturnValue({
      capabilities: () => ({ posts: "supported", media: "supported" }),
    });
    const health = await evaluateProfileHealth(business());
    expect(health.failCount).toBe(0);
    expect(health.scorePercent).toBe(100);
    expect(health.checks.find((c) => c.id === "posts")?.status).toBe("pass");
    expect(health.checks.find((c) => c.id === "photos")?.status).toBe("pass");
  });

  it("marks posts/photos soon when capabilities are unsupported", async () => {
    const health = await evaluateProfileHealth(business());
    expect(health.checks.find((c) => c.id === "posts")?.status).toBe("soon");
    expect(health.checks.find((c) => c.id === "photos")?.status).toBe("soon");
  });

  it("fails missing phone and unanswered reviews", async () => {
    actionCount.mockResolvedValue(2);
    const health = await evaluateProfileHealth(
      business({
        location: {
          id: "l1",
          city: "Pune",
          locality: null,
          state: null,
          postalCode: null,
          address: null,
          phone: null,
          whatsapp: null,
          email: null,
          regularHours: null,
          channels: [],
        },
      })
    );
    expect(health.checks.find((c) => c.id === "phone")?.status).toBe("fail");
    expect(health.checks.find((c) => c.id === "reviews")?.status).toBe("fail");
    expect(health.failCount).toBeGreaterThan(0);
    expect(health.scorePercent).toBeLessThan(100);
  });
});
