import type {
  GbpAttributeValue,
  GbpLocalPost,
  GbpLocation,
  GbpMediaItem,
  GbpPlaceActionLink,
  GbpReview,
  GbpStarRating,
} from "@/server/channels/gbp/types";

/** Everything the demo "Google" holds for one demo workspace. Plain JSON, stored as one row. */
export type DemoState = {
  location: GbpLocation;
  reviews: GbpReview[];
  posts: GbpLocalPost[];
  media: GbpMediaItem[];
  placeLinks: GbpPlaceActionLink[];
  attributes: GbpAttributeValue[];
  /** Makes new post, photo and link names unique. */
  sequence: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Invented reviews: a mix of praise and complaints, some already answered. */
const REVIEWS: readonly [string, GbpStarRating, number, string, string | null][] = [
  ["Priya Nair", 5, 1, "Dr. Mehta explained every step and the root canal did not hurt at all. Very clean clinic.", null],
  ["Daniel Brooks", 2, 2, "I waited 45 minutes past my appointment time and nobody told me why.", null],
  ["Neha Sharma", 5, 3, "बहुत अच्छा अनुभव रहा। स्टाफ़ बहुत विनम्र है और जगह एकदम साफ़-सुथरी है।", null],
  ["Amit Verma", 2, 3, "Bahut der tak wait karna pada aur staff ne kuch bataya bhi nahi.", null],
  ["Ananya Rao", 5, 4, "Took my 6 year old for her first visit. The staff were so patient with her.", null],
  ["Marcus Lee", 4, 6, "Good cleaning and fair price. Parking is a bit difficult.", null],
  ["Sofia Alvarez", 1, 9, "Called three times about a billing mistake and have not had a call back.", null],
  ["Rohan Gupta", 5, 15, "Whitening results are great. Booking on WhatsApp was easy.", "Thank you Rohan, enjoy that smile!"],
  ["Emily Carter", 4, 24, "Friendly reception and a modern setup.", "Thank you Emily, see you at your next check-up."],
  ["Vikram Shah", 5, 41, "Best dentist in the area. Been coming for three years.", "Thank you for trusting us, Vikram."],
];

/**
 * A believable, deliberately imperfect listing: no description, few services and unanswered reviews, so the
 * product has real findings to show and real work to do.
 */
export function buildDemoState(locationResourceName: string, now: Date): DemoState {
  return {
    location: {
      resourceName: locationResourceName,
      accountName: "accounts/demo",
      title: "Sahu Dental Clinic",
      primaryCategory: "Dentist",
      categories: { primary: { id: "categories/gcid:dentist", displayName: "Dentist" }, additional: [] },
      address: { lines: ["2nd Floor, Skyline Plaza, Baner Road"], locality: "Pune", region: "Maharashtra", postalCode: "411045" },
      primaryPhone: "+91 98765 43212",
      websiteUri: null,
      description: null,
      regularHours: {
        periods: (["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const).map((day) => ({
          openDay: day,
          closeDay: day,
          openTime: { hours: 10, minutes: 0 },
          closeTime: { hours: 19, minutes: 0 },
        })),
      },
      serviceAreaPlaces: [],
      serviceNames: ["Root canal", "Teeth cleaning"],
      unreviewedGoogleUpdates: [],
      predefinedServiceNames: ["Teeth whitening", "Dental implants", "Braces", "Tooth extraction"],
      canModifyServices: true,
      verification: "verified",
      placeId: `demo-place-${locationResourceName.split("-").pop()}`,
      latlng: { lat: 18.559, lng: 73.7868 },
      languageCode: "en",
      regionCode: "IN",
    },
    reviews: REVIEWS.map(([reviewerDisplayName, starRating, daysAgo, comment, replyComment], index) => {
      const at = new Date(now.getTime() - daysAgo * DAY_MS).toISOString();
      return {
        name: `accounts/demo/${locationResourceName}/reviews/r${index + 1}`,
        reviewId: `r${index + 1}`,
        starRating,
        comment,
        reviewerDisplayName,
        createTime: at,
        updateTime: at,
        replyComment,
        replyUpdateTime: replyComment ? at : null,
      };
    }),
    posts: [],
    media: [],
    placeLinks: [],
    attributes: [],
    sequence: 0,
  };
}
