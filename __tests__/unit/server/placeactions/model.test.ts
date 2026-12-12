/**
 * @jest-environment node
 */
import type { GbpPlaceActionLink } from "@/server/channels/gbp/types";
import {
  PLACE_ACTION_LABEL,
  buildPlaceActionOptions,
  findSameLink,
  isOffered,
  normalizeUri,
  sameLink,
  shouldBePreferred,
} from "@/server/placeactions/model";
import {
  approvedPlaceActionSchema,
  placeActionKey,
  placeActionPayloadSchema,
} from "@/server/placeactions/payload";

const link = (
  placeActionType: GbpPlaceActionLink["placeActionType"],
  uri: string,
  extra: Partial<GbpPlaceActionLink> = {}
): GbpPlaceActionLink => ({
  name: `locations/1/placeActionLinks/${Math.abs(uri.length * 7)}`,
  placeActionType,
  uri,
  isPreferred: false,
  isEditable: true,
  providerType: "MERCHANT",
  ...extra,
});

describe("normalizeUri and sameLink: cosmetic differences are not different links", () => {
  it("ignores the case of the host, a trailing slash and a default port", () => {
    expect(normalizeUri("https://Example.com/book/")).toBe("https://example.com/book");
    expect(normalizeUri("https://example.com:443/book")).toBe("https://example.com/book");
    expect(normalizeUri("https://example.com/")).toBe("https://example.com");
  });

  it("keeps the path case and the query, which do change the page", () => {
    expect(normalizeUri("https://example.com/Book?x=1")).toBe("https://example.com/Book?x=1");
    expect(normalizeUri("https://example.com/book?x=1")).not.toBe(normalizeUri("https://example.com/book?x=2"));
  });

  it("is the same link only with the same type and the same address", () => {
    expect(sameLink({ placeActionType: "APPOINTMENT", uri: "https://Example.com/a/" }, { placeActionType: "APPOINTMENT", uri: "https://example.com/a" })).toBe(true);
    expect(sameLink({ placeActionType: "APPOINTMENT", uri: "https://example.com/a" }, { placeActionType: "FOOD_ORDERING", uri: "https://example.com/a" })).toBe(false);
    expect(findSameLink([link("APPOINTMENT", "https://example.com/a")], { placeActionType: "APPOINTMENT", uri: "https://EXAMPLE.com/a/" })).not.toBeNull();
  });
});

describe("shouldBePreferred: never take the main spot from a link that is already there", () => {
  it("is preferred only when the listing has no link of that type", () => {
    expect(shouldBePreferred([], "APPOINTMENT")).toBe(true);
    expect(shouldBePreferred([link("FOOD_ORDERING", "https://x.com")], "APPOINTMENT")).toBe(true);
    expect(shouldBePreferred([link("APPOINTMENT", "https://partner.com", { providerType: "AGGREGATOR_3P", isEditable: false })], "APPOINTMENT")).toBe(false);
  });
});

describe("buildPlaceActionOptions: what the card shows", () => {
  it("lists only the types Google offers, with their links, in Google's order, and keeps other links visible", () => {
    const { options, other } = buildPlaceActionOptions(
      [
        { placeActionType: "FOOD_ORDERING", displayName: "Order food" },
        { placeActionType: "DINING_RESERVATION", displayName: "" },
      ],
      [link("FOOD_ORDERING", "https://order.example.com"), link("SHOP_ONLINE", "https://shop.example.com")]
    );
    expect(options.map((o) => o.placeActionType)).toEqual(["FOOD_ORDERING", "DINING_RESERVATION"]);
    expect(options[0].links).toHaveLength(1);
    // Google gave no name: ours is used.
    expect(options[1].displayName).toBe(PLACE_ACTION_LABEL.DINING_RESERVATION);
    expect(other.map((l) => l.placeActionType)).toEqual(["SHOP_ONLINE"]);
  });

  it("shows nothing to add when Google offers no type (most listings), and merges a repeated type", () => {
    expect(buildPlaceActionOptions([], []).options).toEqual([]);
    const twice = buildPlaceActionOptions(
      [
        { placeActionType: "APPOINTMENT", displayName: "Book" },
        { placeActionType: "APPOINTMENT", displayName: "Book again" },
      ],
      []
    );
    expect(twice.options).toHaveLength(1);
  });

  it("knows whether a type is offered", () => {
    const offered = [{ placeActionType: "APPOINTMENT" as const, displayName: "Book" }];
    expect(isOffered(offered, "APPOINTMENT")).toBe(true);
    expect(isOffered(offered, "SHOP_ONLINE")).toBe(false);
  });
});

describe("the stored link", () => {
  it("accepts a public https link and one of the seven types", () => {
    expect(placeActionPayloadSchema.safeParse({ placeActionType: "APPOINTMENT", uri: " https://example.com/book " }).success).toBe(true);
  });

  it("refuses http, local and private addresses, an unknown type, an empty link and a huge one", () => {
    const base = { placeActionType: "APPOINTMENT" };
    for (const uri of ["http://example.com", "https://localhost/a", "https://192.168.1.5/a", "javascript:alert(1)", "", "not a url", `https://example.com/${"a".repeat(2100)}`]) {
      expect(placeActionPayloadSchema.safeParse({ ...base, uri }).success).toBe(false);
    }
    expect(placeActionPayloadSchema.safeParse({ placeActionType: "TELEPORT", uri: "https://example.com" }).success).toBe(false);
  });

  it("keeps the created link's name once Google made it", () => {
    const parsed = approvedPlaceActionSchema.safeParse({ placeActionType: "APPOINTMENT", uri: "https://example.com/a", linkName: "locations/1/placeActionLinks/9" });
    expect(parsed.success && parsed.data.linkName).toBe("locations/1/placeActionLinks/9");
  });

  it("gives the same idempotency key to the same link written two ways", () => {
    expect(placeActionKey("b1", "APPOINTMENT", "https://Example.com/a/")).toBe(placeActionKey("b1", "APPOINTMENT", "https://example.com/a"));
    expect(placeActionKey("b1", "APPOINTMENT", "https://example.com/a")).not.toBe(placeActionKey("b2", "APPOINTMENT", "https://example.com/a"));
  });
});
