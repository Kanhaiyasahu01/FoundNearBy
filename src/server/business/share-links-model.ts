import {
  googleDirectionsUrl,
  googleMapsPlaceUrl,
  googleWriteReviewUrl,
} from "@/server/reputation/url-helpers";

/** One link the owner can share, with what it is for. */
export type ShareLink = {
  id: "maps" | "directions" | "review";
  label: string;
  /** One plain line on where to use it. */
  use: string;
  url: string;
};

/**
 * The three Google links an owner shares most, built from the stored place ID alone: no Google call,
 * no key. Empty when the listing has no place ID yet (we never guess one).
 */
export function buildShareLinks(placeId: string | null, businessName: string): ShareLink[] {
  const id = placeId?.trim();
  if (!id) return [];
  return [
    {
      id: "maps",
      label: "Find us on Google Maps",
      use: "For your website, Instagram bio and WhatsApp status.",
      url: googleMapsPlaceUrl(id, businessName),
    },
    {
      id: "directions",
      label: "Get directions",
      use: "For customers who ask \"where are you?\". It opens the route in their Maps app.",
      url: googleDirectionsUrl(id, businessName),
    },
    {
      id: "review",
      label: "Write a review",
      use: "For receipts and posters. The Reviews tool has a printable QR for this one.",
      url: googleWriteReviewUrl(id),
    },
  ];
}
