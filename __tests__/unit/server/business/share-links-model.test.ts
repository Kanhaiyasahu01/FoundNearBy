import { buildShareLinks } from "@/server/business/share-links-model";
import {
  googleDirectionsUrl,
  googleMapsPlaceUrl,
  googleWriteReviewUrl,
} from "@/server/reputation/url-helpers";

const PLACE = "ChIJN1t_tDeuEmsRUsoyG83frY4";

describe("Google link builders (documented Maps URL forms, no key)", () => {
  it("builds the Maps page link from the place ID and the name", () => {
    const url = new URL(googleMapsPlaceUrl(PLACE, "Green Leaf Center"));
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("query")).toBe("Green Leaf Center");
    expect(url.searchParams.get("query_place_id")).toBe(PLACE);
  });

  it("builds the directions link with the place as the destination", () => {
    const url = new URL(googleDirectionsUrl(PLACE, "Green Leaf Center"));
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("destination")).toBe("Green Leaf Center");
    expect(url.searchParams.get("destination_place_id")).toBe(PLACE);
  });

  it("encodes names with &, accents and spaces, so a name cannot add a parameter", () => {
    const url = new URL(googleMapsPlaceUrl(PLACE, "Tom & Jerry's Café&query_place_id=evil"));
    expect(url.searchParams.get("query")).toBe("Tom & Jerry's Café&query_place_id=evil");
    expect(url.searchParams.getAll("query_place_id")).toEqual([PLACE]);
  });

  it("falls back to a generic name when the name is blank, and refuses a blank place ID", () => {
    expect(new URL(googleMapsPlaceUrl(PLACE, "  ")).searchParams.get("query")).toBe("Business");
    expect(() => googleMapsPlaceUrl("  ", "X")).toThrow();
    expect(() => googleDirectionsUrl("", "X")).toThrow();
  });
});

describe("buildShareLinks", () => {
  it("gives Maps, directions and write-a-review, in that order, from one place ID", () => {
    const links = buildShareLinks(PLACE, "Green Leaf Center");
    expect(links.map((l) => l.id)).toEqual(["maps", "directions", "review"]);
    expect(links[0].url).toBe(googleMapsPlaceUrl(PLACE, "Green Leaf Center"));
    expect(links[1].url).toBe(googleDirectionsUrl(PLACE, "Green Leaf Center"));
    expect(links[2].url).toBe(googleWriteReviewUrl(PLACE));
    for (const link of links) {
      expect(link.url.startsWith("https://")).toBe(true);
      expect(link.label.length).toBeGreaterThan(0);
      expect(link.use.length).toBeGreaterThan(0);
    }
  });

  it("returns nothing when there is no place ID, and never guesses one", () => {
    expect(buildShareLinks(null, "X")).toEqual([]);
    expect(buildShareLinks("   ", "X")).toEqual([]);
  });
});
