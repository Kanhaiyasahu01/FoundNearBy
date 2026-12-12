import type { GbpMediaItem } from "@/server/channels/gbp/types";
import {
  approvedMediaCreateSchema,
  describeMediaDetails,
  mediaCategoryLabel,
  mediaCreatePayloadSchema,
} from "@/server/media/payload";
import { isSinglePhotoCategory, photoIsOnGoogle } from "@/server/media/readback";

const base = { mediaFormat: "PHOTO", sourceUrl: "https://cdn.example/a.jpg" };

function remote(googleUrl: string | null): GbpMediaItem {
  return {
    name: "accounts/1/locations/9/media/profile",
    mediaFormat: "PHOTO",
    sourceUrl: null,
    googleUrl,
    thumbnailUrl: null,
    description: null,
    createTime: null,
    category: "PROFILE",
    hasAttribution: false,
  };
}

describe("media payload categories", () => {
  it("still reads an action saved before categories existed (no category means ADDITIONAL)", () => {
    const parsed = mediaCreatePayloadSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    expect(approvedMediaCreateSchema.safeParse({ ...base, mediaName: "accounts/1/locations/9/media/m1" }).success).toBe(true);
  });

  it("accepts the categories a general business can use and refuses LOGO, ROOMS and anything else", () => {
    for (const category of ["COVER", "PROFILE", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "COMMON_AREA", "TEAMS", "ADDITIONAL"]) {
      expect(mediaCreatePayloadSchema.safeParse({ ...base, category }).success).toBe(true);
    }
    for (const category of ["LOGO", "ROOMS", "MENU", "FOOD_AND_DRINK", "CATEGORY_UNSPECIFIED", "cover", ""]) {
      expect(mediaCreatePayloadSchema.safeParse({ ...base, category }).success).toBe(false);
    }
  });

  it("keeps the previous photo's URL on an approved cover or profile photo", () => {
    const approved = approvedMediaCreateSchema.parse({ ...base, category: "PROFILE", previousGoogleUrl: "https://lh3.example/old" });
    expect(approved.previousGoogleUrl).toBe("https://lh3.example/old");
    expect(approvedMediaCreateSchema.safeParse({ ...base, category: "COVER", previousGoogleUrl: null }).success).toBe(true);
  });
});

describe("labels and the approval summary", () => {
  it("names each category plainly, shows LOGO as the profile photo, and reads an unknown one as Other", () => {
    expect(mediaCategoryLabel("EXTERIOR")).toBe("Outside / storefront");
    expect(mediaCategoryLabel("LOGO")).toBe(mediaCategoryLabel("PROFILE"));
    expect(mediaCategoryLabel("ROOMS")).toBe("Other");
    expect(mediaCategoryLabel("SOMETHING_NEW")).toBe("Other");
    expect(mediaCategoryLabel(null)).toBe("Other");
  });

  it("tells the owner where the photo goes, and that a cover or profile photo is one of a kind", () => {
    expect(describeMediaDetails({ category: "INTERIOR", description: "The salon floor" })).toBe(
      "Goes in: Inside\nCaption: The salon floor"
    );
    expect(describeMediaDetails({})).toBe("Goes in: Other photos");
    expect(describeMediaDetails({ category: "COVER" })).toContain("only one of these");
    expect(describeMediaDetails({ category: "PROFILE" })).toContain("photo on Google changed");
  });
});

describe("photoIsOnGoogle (the read-back rule)", () => {
  it("an ordinary photo is on Google when its name reads back", () => {
    expect(photoIsOnGoogle({ category: "INTERIOR" }, remote("https://lh3.example/x"))).toBe(true);
    expect(photoIsOnGoogle({}, remote(null))).toBe(true);
    expect(photoIsOnGoogle({ category: "INTERIOR" }, null)).toBe(false);
  });

  it("a profile photo keeps one fixed name, so the OLD photo must not count as ours", () => {
    const approved = { category: "PROFILE" as const, previousGoogleUrl: "https://lh3.example/old" };
    expect(photoIsOnGoogle(approved, remote("https://lh3.example/old"))).toBe(false);
    expect(photoIsOnGoogle(approved, remote("https://lh3.example/new"))).toBe(true);
    expect(photoIsOnGoogle(approved, remote(null))).toBe(false);
    expect(photoIsOnGoogle(approved, null)).toBe(false);
  });

  it("when nothing was there before, a cover or profile photo existing is enough", () => {
    expect(photoIsOnGoogle({ category: "COVER", previousGoogleUrl: null }, remote("https://lh3.example/new"))).toBe(true);
    expect(photoIsOnGoogle({ category: "COVER" }, remote("https://lh3.example/new"))).toBe(true);
  });

  it("only cover and profile are single-photo categories", () => {
    expect(isSinglePhotoCategory("COVER")).toBe(true);
    expect(isSinglePhotoCategory("PROFILE")).toBe(true);
    expect(isSinglePhotoCategory("INTERIOR")).toBe(false);
    expect(isSinglePhotoCategory(undefined)).toBe(false);
  });
});
