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

import { listOptimizationSuggestions } from "@/server/optimization/suggestions";

function business(
  overrides: Partial<BusinessSnapshot> = {}
): BusinessSnapshot {
  return {
    id: "b1",
    name: "Shop",
    category: "Salon",
    type: "STOREFRONT",
    description: "A".repeat(100),
    website: "https://example.com",
    onboardingStatus: "STARTER_COMPLETE",
    location: {
      id: "l1",
      city: "Pune",
      locality: null,
      state: null,
      postalCode: null,
      address: null,
      phone: "9876543210",
      whatsapp: null,
      email: null,
      regularHours: { periods: [] },
      channels: [],
    },
    services: [
      { id: "s1", name: "Cut" },
      { id: "s2", name: "Color" },
      { id: "s3", name: "Style" },
      { id: "s4", name: "Wash" },
      { id: "s5", name: "Blow" },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  countAwaitingApproval.mockResolvedValue(0);
  actionCount.mockResolvedValue(0);
  getGbpProvider.mockReturnValue({
    capabilities: () => ({
      posts: "unsupported",
      media: "unsupported",
    }),
  });
});

describe("listOptimizationSuggestions", () => {
  it("marks posts and photos as soon when capabilities are unsupported", async () => {
    const items = await listOptimizationSuggestions(business());
    expect(items.some((i) => i.id === "posts" && i.kind === "soon")).toBe(true);
    expect(items.some((i) => i.id === "photos" && i.kind === "soon")).toBe(
      true
    );
  });

  it("suggests description and services when thin", async () => {
    const items = await listOptimizationSuggestions(
      business({
        description: "short",
        services: [{ id: "s1", name: "Cut" }],
      })
    );
    expect(items.find((i) => i.id === "description")?.kind).toBe("suggested");
    expect(items.find((i) => i.id === "services")?.kind).toBe("fix");
  });

  it("omits soon posts/photos when the provider supports them", async () => {
    getGbpProvider.mockReturnValue({
      capabilities: () => ({
        posts: "supported",
        media: "supported",
      }),
    });
    const items = await listOptimizationSuggestions(business());
    expect(items.some((i) => i.id === "posts")).toBe(false);
    expect(items.some((i) => i.id === "photos")).toBe(false);
  });
});
