/**
 * @jest-environment node
 */

const listMedia = jest.fn();
const findMany = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: { action: { findMany: (...args: unknown[]) => findMany(...args) } } }));
jest.mock("@/server/actions/gbp-target", () => ({
  loadGbpTarget: async () => ({ organizationId: "o1", externalRef: "ext1" }),
  resolveGbpRead: async () => ({
    resourceName: "accounts/1/locations/9",
    provider: { capabilities: () => ({ media: "supported" }), listMedia: (...args: unknown[]) => listMedia(...args) },
  }),
}));
jest.mock("@/server/channels/gbp/google-access", () => ({ googleAccess: async () => ({ allowed: true }) }));

import { listOwnGooglePhotos } from "@/server/media/own-photos";

const item = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  mediaFormat: "PHOTO",
  sourceUrl: null,
  googleUrl: `https://lh3.example/${name}`,
  thumbnailUrl: `https://lh3.example/${name}=s100`,
  description: null,
  createTime: null,
  category: "EXTERIOR",
  hasAttribution: false,
  ...over,
});

describe("listOwnGooglePhotos: the photos the owner can pick for a post", () => {
  beforeEach(() => {
    listMedia.mockReset();
    findMany.mockReset();
    findMany.mockResolvedValue([]);
  });

  it("offers the owner's own photos with their Google link and a label, and leaves out customers' photos and non-https links", async () => {
    listMedia.mockResolvedValue({
      items: [item("a"), item("b", { hasAttribution: true }), item("c", { googleUrl: "http://insecure.example/c" }), item("d", { thumbnailUrl: null, category: "TEAMS" })],
      total: 4,
    });
    const choices = await listOwnGooglePhotos("b1", "o1");
    expect(choices.map((c) => c.id)).toEqual(["a", "d"]);
    expect(choices[0]).toEqual({ id: "a", url: "https://lh3.example/a", thumb: "https://lh3.example/a=s100", label: "Outside / storefront", tag: null, category: "EXTERIOR" });
    expect(choices[1].thumb).toBe("https://lh3.example/d");
  });

  it("is empty when Google cannot be read, never an error on the composer", async () => {
    const { GbpApiError } = await import("@/server/channels/gbp/errors");
    listMedia.mockRejectedValue(new GbpApiError("down", 500));
    await expect(listOwnGooglePhotos("b1", "o1")).resolves.toEqual([]);
  });
});

describe("listOwnGooglePhotos: the owner's private tags", () => {
  beforeEach(() => {
    listMedia.mockReset();
    findMany.mockReset();
  });

  it("attaches the tag the owner gave a photo when it was added through FoundNearBy", async () => {
    listMedia.mockResolvedValue({ items: [item("accounts/1/locations/9/media/m1"), item("accounts/1/locations/9/media/m2")], total: 2 });
    findMany.mockResolvedValue([
      { approvedPayload: { mediaFormat: "PHOTO", sourceUrl: "https://res.example.com/x.jpg", mediaName: "accounts/1/locations/9/media/m1", tag: "diwali" } },
      { approvedPayload: { mediaFormat: "PHOTO", sourceUrl: "https://res.example.com/y.jpg", mediaName: "accounts/1/locations/9/media/other", tag: "offer" } },
      { approvedPayload: null },
    ]);
    const choices = await listOwnGooglePhotos("b1", "o1");
    expect(choices.map((c) => c.tag)).toEqual(["diwali", null]);
  });
});

describe("loadUsedPhotoNames", () => {
  it("collects the Google names of photos used in recent posts, from the approved and the proposed text", async () => {
    findMany.mockReset();
    findMany.mockResolvedValue([{ approvedPayload: { photoMediaName: "n1" }, payload: { photoMediaName: "n1" } }, { approvedPayload: null, payload: { photoMediaName: "n2" } }, { approvedPayload: null, payload: { photoMediaName: null } }]);
    const { loadUsedPhotoNames } = await import("@/server/media/own-photos");
    expect([...(await loadUsedPhotoNames("b1"))].sort()).toEqual(["n1", "n2"]);
  });
});
