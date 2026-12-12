/**
 * @jest-environment node
 */
import type { BusinessSnapshot } from "@/server/business/access";

const getLatestAudit = jest.fn();
const loadReviewReplyRules = jest.fn();
const findMany = jest.fn();
const getGbpProvider = jest.fn();

jest.mock("@/server/audit/access", () => ({
  getLatestAudit: (...args: unknown[]) => getLatestAudit(...args),
}));

jest.mock("@/server/reputation/reply-rules-store", () => ({
  loadReviewReplyRules: (...args: unknown[]) => loadReviewReplyRules(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    action: {
      findMany: (...args: unknown[]) => findMany(...args),
    },
  },
}));

jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => getGbpProvider(),
}));

import { loadDashboardScores } from "@/server/dashboard/scores";
import { parseReviewReplyRules } from "@/server/reputation/reply-rules";

const BUSINESS: BusinessSnapshot = {
  id: "b1",
  name: "Shop",
  category: "Salon",
  type: "STOREFRONT",
  description: "A full description that is long enough for completeness.",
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
    regularHours: null,
    channels: [],
  },
  services: [{ id: "s1", name: "Cut" }],
};

beforeEach(() => {
  jest.resetAllMocks();
  getGbpProvider.mockReturnValue(null);
  getLatestAudit.mockResolvedValue(null);
  findMany.mockResolvedValue([]);
  // The old review autopilot switch is on, so 4 and 5 stars are automatic.
  loadReviewReplyRules.mockResolvedValue(parseReviewReplyRules(null, true));
});

describe("loadDashboardScores", () => {
  it("uses completeness when no complete audit exists", async () => {
    const scores = await loadDashboardScores(BUSINESS);
    expect(scores.optimizationSource).toBe("completeness");
    expect(scores.optimizationPercent).toBeGreaterThan(0);
    // Review replies are the only type that can run without a tap, and a rule sends on its own.
    expect(scores.automationPercent).toBe(100);
    expect(scores.reviewAverage).toBeNull();
  });

  it("scores automation 0 when every star rating waits for the owner", async () => {
    loadReviewReplyRules.mockResolvedValue(parseReviewReplyRules(null, false));
    const scores = await loadDashboardScores(BUSINESS);
    expect(scores.automationPercent).toBe(0);
  });

  it("prefers a complete audit score for optimization", async () => {
    getLatestAudit.mockResolvedValue({
      status: "COMPLETE",
      overallScore: 77,
    });
    const scores = await loadDashboardScores(BUSINESS);
    expect(scores.optimizationSource).toBe("audit");
    expect(scores.optimizationPercent).toBe(77);
  });

  it("averages star ratings from review payloads", async () => {
    findMany.mockResolvedValue([
      { payload: { starRating: 5 } },
      { payload: { starRating: 3 } },
      { payload: { other: true } },
    ]);
    const scores = await loadDashboardScores(BUSINESS);
    expect(scores.reviewAverage).toBe(4);
    expect(scores.reviewSampleSize).toBe(2);
  });
});
