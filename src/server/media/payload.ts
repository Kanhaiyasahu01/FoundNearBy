import { z } from "zod";
import { GBP_MEDIA_UPLOAD_CATEGORIES, type GbpMediaCategory } from "@/server/channels/gbp/types";

/** Owner-facing name for each photo category (LOGO is deprecated by Google and never offered). */
export const MEDIA_CATEGORY_LABEL: Record<GbpMediaCategory, string> = {
  COVER: "Cover photo (one per Google profile)",
  PROFILE: "Logo / profile photo (one per Google profile)",
  EXTERIOR: "Outside / storefront",
  INTERIOR: "Inside",
  PRODUCT: "Products",
  AT_WORK: "At work",
  COMMON_AREA: "Common area",
  TEAMS: "Team",
  ADDITIONAL: "Other photos",
};

/**
 * What the approval screen shows next to a photo: where it will go and its caption. A
 * cover or profile photo gets a plain note, because a listing has only one of each.
 */
export function describeMediaDetails(payload: {
  category?: GbpMediaCategory;
  description?: string | null;
}): string {
  const category = payload.category ?? "ADDITIONAL";
  return [
    `Goes in: ${MEDIA_CATEGORY_LABEL[category]}`,
    category === "COVER" || category === "PROFILE"
      ? "A Google profile has only one of these. We confirm it by checking that the photo on Google changed."
      : null,
    payload.description ? `Caption: ${payload.description}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/** The label for a category string Google returned; a value we do not know reads "Other". */
export function mediaCategoryLabel(category: string | null): string {
  if (category === "LOGO") return MEDIA_CATEGORY_LABEL.PROFILE;
  if (category && category in MEDIA_CATEGORY_LABEL) {
    return MEDIA_CATEGORY_LABEL[category as GbpMediaCategory];
  }
  return "Other";
}

/** Max length for an optional photo caption. */
export const MEDIA_DESCRIPTION_MAX = 1000;

const sourceUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((u) => u.startsWith("https://"), "Photo URL must be https");

/** Proposal payload for a PHOTO media create Action: a public https link Google fetches the photo from. */
export const mediaCreatePayloadSchema = z.object({
  mediaFormat: z.literal("PHOTO"),
  /** Where it belongs on the listing. Optional so actions saved before categories existed still parse (they mean `ADDITIONAL`). */
  category: z.enum(GBP_MEDIA_UPLOAD_CATEGORIES).optional(),
  sourceUrl: sourceUrlSchema,
  description: z.string().trim().max(MEDIA_DESCRIPTION_MAX).nullable().optional(),
  /** When the photo goes to Google (a photo drip); absent or null means as soon as it is approved. */
  scheduledFor: z.string().datetime().nullable().optional(),
  /** Groups the photos of one drip so "Approve all" approves exactly that batch and nothing else. */
  batchId: z.string().trim().min(1).max(64).nullable().optional(),
  /** The owner's own private word for the photo ("diwali", "product"); never sent to Google. Used to find a fitting photo for a post. */
  tag: z.string().trim().min(1).max(30).nullable().optional(),
});

/** Frozen approved payload; `mediaName` filled after apply for verify. */
export const approvedMediaCreateSchema = mediaCreatePayloadSchema.extend({
  mediaName: z.string().trim().min(1).optional(),
  /**
   * For a cover or profile photo (only one per listing): the Google URL of the photo that was
   * there when we sent this, or null if none. A profile photo keeps one fixed name, so
   * "it exists" proves nothing; the read-back needs the photo to have CHANGED.
   */
  previousGoogleUrl: z.string().nullable().optional(),
});

export type MediaCreatePayload = z.infer<typeof mediaCreatePayloadSchema>;
export type ApprovedMediaCreate = z.infer<typeof approvedMediaCreateSchema>;
