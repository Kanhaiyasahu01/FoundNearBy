import type {
  GbpPlaceActionLink,
  GbpPlaceActionType,
  GbpPlaceActionTypeOption,
} from "@/server/channels/gbp/types";

/**
 * Booking and ordering links (Google's Place Actions): the pure rules. Which of the seven link types a
 * listing may have is decided by Google at run time, so everything here starts from what Google offers.
 */

/** What the owner sees for each link type when Google gives no name of its own. */
export const PLACE_ACTION_LABEL: Record<GbpPlaceActionType, string> = {
  APPOINTMENT: "Book an appointment",
  ONLINE_APPOINTMENT: "Book an online appointment",
  DINING_RESERVATION: "Reserve a table",
  FOOD_ORDERING: "Order food",
  FOOD_DELIVERY: "Order delivery",
  FOOD_TAKEOUT: "Order takeout",
  SHOP_ONLINE: "Shop online",
};

/**
 * A link address in one comparable form: lower-case scheme and host, no default port, no trailing
 * slash on the path, query kept. Two addresses that differ only in these ways are the same link, so a
 * read-back is never held up by a cosmetic difference. Returns the input trimmed when it is not a URL.
 */
export function normalizeUri(uri: string): string {
  const trimmed = uri.trim();
  try {
    const url = new URL(trimmed);
    const path = url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.host}${path}${url.search}`;
  } catch {
    return trimmed;
  }
}

/** Whether two links are the same: the same type and the same address (after `normalizeUri`). */
export function sameLink(
  a: { placeActionType: string; uri: string },
  b: { placeActionType: string; uri: string }
): boolean {
  return a.placeActionType === b.placeActionType && normalizeUri(a.uri) === normalizeUri(b.uri);
}

/** The listing's link that is the same as this one, if any. */
export function findSameLink(
  links: readonly GbpPlaceActionLink[],
  wanted: { placeActionType: string; uri: string }
): GbpPlaceActionLink | null {
  return links.find((link) => sameLink(link, wanted)) ?? null;
}

/**
 * Whether the new link should be marked preferred. Google allows one preferred link per type and a new
 * preferred one replaces the current one, which may be a partner's booking link. So ours is preferred
 * only when the listing has no link of that type yet.
 */
export function shouldBePreferred(
  links: readonly GbpPlaceActionLink[],
  placeActionType: GbpPlaceActionType
): boolean {
  return !links.some((link) => link.placeActionType === placeActionType);
}

/** One link type the card shows: what Google offers, and the links already on the listing for it. */
export type PlaceActionOption = {
  placeActionType: GbpPlaceActionType;
  displayName: string;
  links: readonly GbpPlaceActionLink[];
};

/**
 * The card's rows: every link type Google offers this listing, with the links already there for it, in
 * Google's order. A link of a type Google no longer offers is not lost: it is returned in `other` so the
 * owner can still see it. Pure.
 */
export function buildPlaceActionOptions(
  offered: readonly GbpPlaceActionTypeOption[],
  links: readonly GbpPlaceActionLink[]
): { options: PlaceActionOption[]; other: GbpPlaceActionLink[] } {
  const seen = new Set<GbpPlaceActionType>();
  const options: PlaceActionOption[] = [];
  for (const offer of offered) {
    if (seen.has(offer.placeActionType)) continue;
    seen.add(offer.placeActionType);
    options.push({
      placeActionType: offer.placeActionType,
      displayName: offer.displayName || PLACE_ACTION_LABEL[offer.placeActionType],
      links: links.filter((link) => link.placeActionType === offer.placeActionType),
    });
  }
  return { options, other: links.filter((link) => !seen.has(link.placeActionType)) };
}

/** Whether Google offers the listing this link type right now. */
export function isOffered(
  offered: readonly GbpPlaceActionTypeOption[],
  placeActionType: GbpPlaceActionType
): boolean {
  return offered.some((offer) => offer.placeActionType === placeActionType);
}
