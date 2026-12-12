/**
 * @jest-environment node
 */

const findMany = jest.fn();
const leadAggregate = jest.fn();
const readGate = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    action: {
      findMany: (...args: unknown[]) => findMany(...args),
    },
    lead: {
      aggregate: (...args: unknown[]) => leadAggregate(...args),
    },
  },
}));

const askNudge = jest.fn();
jest.mock("@/server/reputation/ask-nudge", () => ({
  loadReviewAskNudge: (...args: unknown[]) => askNudge(...args),
}));

jest.mock("@/server/channels/gbp/listing-verification", () => ({
  readListingVerificationGate: (...args: unknown[]) => readGate(...args),
}));

import { GbpListingVerification } from "@/generated/prisma/enums";
import { loadAttentionFeed } from "@/server/attention/feed";

const openGate = {
  blocked: false,
  verification: GbpListingVerification.UNKNOWN,
  externalId: null,
  message: null,
};

const blockedGate = {
  blocked: true,
  verification: GbpListingVerification.UNVERIFIED,
  externalId: "google:locations/1",
  message: "Verify for smooth updates.",
};

describe("loadAttentionFeed", () => {
  beforeEach(() => {
    findMany.mockReset();
    leadAggregate.mockReset();
    readGate.mockReset();
    askNudge.mockReset();
    askNudge.mockResolvedValue(false);
    leadAggregate.mockResolvedValue({
      _count: { _all: 0 },
      _min: { createdAt: null },
    });
    readGate.mockResolvedValue(openGate);
  });

  it("ranks failed above low-star reviews above other awaiting", async () => {
    const now = Date.now();
    findMany.mockResolvedValue([
      {
        id: "a-await",
        type: "GBP_PROFILE_UPDATE",
        status: "AWAITING_APPROVAL",
        payload: {},
        createdAt: new Date(now - 1000),
        lastError: null,
        recommendation: { title: "Update website" },
      },
      {
        id: "a-low",
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
        payload: { starRating: 2 },
        createdAt: new Date(now - 500),
        lastError: null,
        recommendation: { title: "Reply to 2★" },
      },
      {
        id: "a-fail",
        type: "GBP_REVIEW_REPLY",
        status: "FAILED",
        payload: { starRating: 5 },
        createdAt: new Date(now - 2000),
        lastError: "Quota",
        recommendation: { title: "Reply failed" },
      },
    ]);

    const result = await loadAttentionFeed("b1", 8);

    expect(result.items.map((i) => i.id)).toEqual([
      "a-fail",
      "a-low",
      "a-await",
    ]);
    expect(result.items[0]?.kind).toBe("failed");
    expect(result.items[1]?.kind).toBe("low_star_review");
    expect(result.items[2]?.kind).toBe("awaiting_approval");
    expect(result.failedCount).toBe(1);
    expect(result.awaitingCount).toBe(2);
    expect(result.newEnquiryCount).toBe(0);
    expect(result.verifyListingCount).toBe(0);
  });

  it("surfaces unverified listing ahead of ordinary approvals", async () => {
    readGate.mockResolvedValue(blockedGate);
    findMany.mockResolvedValue([
      {
        id: "a-await",
        type: "GBP_PROFILE_UPDATE",
        status: "AWAITING_APPROVAL",
        payload: {},
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Update website" },
      },
    ]);

    const result = await loadAttentionFeed("b1", 8);

    expect(result.verifyListingCount).toBe(1);
    expect(result.items[0]?.kind).toBe("verify_listing");
    expect(result.items[0]?.href).toBe("/account#google-listing");
    expect(result.items[0]?.title).toMatch(/Verify your Google Business/i);
    expect(result.items.map((i) => i.id)).toEqual([
      "verify-listing:b1",
      "a-await",
    ]);
  });

  it("adds the weekly ask-for-reviews reminder after urgent items and ahead of ordinary approvals", async () => {
    askNudge.mockResolvedValue(true);
    findMany.mockResolvedValue([
      {
        id: "a-await",
        type: "GBP_PROFILE_UPDATE",
        status: "AWAITING_APPROVAL",
        payload: {},
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Update website" },
      },
    ]);
    const result = await loadAttentionFeed("b1", 8);
    expect(result.items.map((i) => i.id)).toEqual(["ask-reviews:b1", "a-await"]);
    expect(result.items[0]?.href).toBe("/tools/reviews");
  });

  it("surfaces new enquiries ahead of ordinary approvals", async () => {
    const oldest = new Date("2026-11-10T08:00:00Z");
    leadAggregate.mockResolvedValue({
      _count: { _all: 3 },
      _min: { createdAt: oldest },
    });
    findMany.mockResolvedValue([
      {
        id: "a-await",
        type: "GBP_PROFILE_UPDATE",
        status: "AWAITING_APPROVAL",
        payload: {},
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Update website" },
      },
    ]);
    const result = await loadAttentionFeed("b1", 8);
    expect(result.items[0]?.kind).toBe("new_enquiries");
    expect(result.items[0]?.href).toBe("/tools/enquiries");
    expect(result.items[0]?.createdAt).toEqual(oldest);
    expect(result.newEnquiryCount).toBe(3);
  });

  it("asks for a photo when a waiting post wanted one: one request, ahead of the weekly reminder", async () => {
    askNudge.mockResolvedValue(true);
    findMany.mockResolvedValue([
      {
        id: "post-1",
        type: "GBP_LOCAL_POST",
        status: "AWAITING_APPROVAL",
        payload: { summary: "Diwali offer", photoWanted: true, photoHint: "diwali offer" },
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Post" },
      },
      {
        id: "post-2",
        type: "GBP_LOCAL_POST",
        status: "AWAITING_APPROVAL",
        payload: { summary: "Another", photoWanted: true },
        createdAt: new Date(Date.now() - 1000),
        lastError: null,
        recommendation: { title: "Post" },
      },
    ]);
    const result = await loadAttentionFeed("b1", 8);
    const photoRows = result.items.filter((i) => i.kind === "add_photo");
    expect(photoRows).toHaveLength(1);
    expect(photoRows[0]).toMatchObject({ href: "/actions/post-1", priority: 25 });
    expect(result.items.map((i) => i.kind).slice(0, 2)).toEqual(["add_photo", "ask_reviews"]);
  });

  it("does not ask when the post already has its photo", async () => {
    findMany.mockResolvedValue([
      {
        id: "post-1",
        type: "GBP_LOCAL_POST",
        status: "AWAITING_APPROVAL",
        payload: { summary: "x", photoWanted: true, imageUrl: "https://img.example/a.jpg" },
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Post" },
      },
    ]);
    const result = await loadAttentionFeed("b1", 8);
    expect(result.items.some((i) => i.kind === "add_photo")).toBe(false);
  });

  it("does not treat 4★ review replies as low-star", async () => {
    findMany.mockResolvedValue([
      {
        id: "a-high",
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
        payload: { starRating: 4 },
        createdAt: new Date(),
        lastError: null,
        recommendation: { title: "Thanks" },
      },
    ]);

    const result = await loadAttentionFeed("b1");
    expect(result.items[0]?.kind).toBe("awaiting_approval");
  });
});
