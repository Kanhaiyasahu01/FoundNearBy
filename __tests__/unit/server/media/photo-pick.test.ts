import { chooseDraftPhotos, matchingTag, type PickablePhoto } from "@/server/media/photo-pick";

const photo = (id: string, category: string | null, tag: string | null = null): PickablePhoto => ({ id, url: `https://lh3.example/${id}`, category, tag });

describe("matchingTag: a post's topic finds the owner's tag", () => {
  it("matches when every word of the tag is in the topic, preferring the longest tag", () => {
    expect(matchingTag("Diwali offer on sweets", ["diwali", "offer", null])).toBe("diwali");
    expect(matchingTag("new arrival offer", ["offer", "new arrival"])).toBe("new arrival");
    expect(matchingTag("Diwali!!", ["diwali"])).toBe("diwali");
  });

  it("is null with no topic or no fitting tag", () => {
    expect(matchingTag(null, ["diwali"])).toBeNull();
    expect(matchingTag("   ", ["diwali"])).toBeNull();
    expect(matchingTag("monsoon care", ["diwali", "offer"])).toBeNull();
    expect(matchingTag("diwali", [null, null])).toBeNull();
  });
});

describe("chooseDraftPhotos: a different picture for each post, or ask the owner", () => {
  const pool = [photo("cover", "COVER"), photo("logo", "PROFILE"), photo("shop", "EXTERIOR"), photo("cake", "PRODUCT"), photo("team", "TEAMS"), photo("work", "AT_WORK")];
  const none = new Set<string>();

  it("never uses the cover or logo, and prefers products, then the work, the place and people", () => {
    const picks = chooseDraftPhotos({ count: 4, candidates: pool, usedNames: none, wantedTag: null, hasTopic: false });
    expect(picks.map((p) => p?.id)).toEqual(["cake", "work", "shop", "team"]);
  });

  it("skips photos already used in a post, and gives null (ask the owner) once the pool runs out", () => {
    const picks = chooseDraftPhotos({ count: 3, candidates: pool, usedNames: new Set(["cake", "work", "shop"]), wantedTag: null, hasTopic: false });
    expect(picks.map((p) => p?.id ?? null)).toEqual(["team", null, null]);
  });

  it("with a topic, uses only photos tagged for it; an unrelated picture is worse than asking", () => {
    const tagged = [...pool, photo("lights", "ADDITIONAL", "diwali"), photo("sweets", "PRODUCT", "diwali")];
    const picks = chooseDraftPhotos({ count: 3, candidates: tagged, usedNames: none, wantedTag: "diwali", hasTopic: true });
    expect(picks.map((p) => p?.id ?? null)).toEqual(["sweets", "lights", null]);
    // A topic that matches no tag gets no photo at all.
    expect(chooseDraftPhotos({ count: 2, candidates: pool, usedNames: none, wantedTag: null, hasTopic: true })).toEqual([null, null]);
  });

  it("with no topic, a photo kept for an occasion is not used, but a plainly described one is", () => {
    const picks = chooseDraftPhotos({
      count: 2,
      candidates: [photo("lights", "EXTERIOR", "diwali"), photo("cake", "PRODUCT", "product"), photo("shop", "EXTERIOR")],
      usedNames: none,
      wantedTag: null,
      hasTopic: false,
    });
    expect(picks.map((p) => p?.id ?? null)).toEqual(["cake", "shop"]);
  });
});
