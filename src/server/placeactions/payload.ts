import { z } from "zod";
import { GBP_PLACE_ACTION_TYPES } from "@/server/channels/gbp/types";
import { normalizeUri } from "@/server/placeactions/model";
import { isPublicHttpsUrl } from "@/server/reputation/url-helpers";

/** Longest link we accept (Google's own limit for a URL). */
export const PLACE_ACTION_URI_MAX = 2048;

/** A booking or ordering link: a public https address, because customers tap it from Google. */
const linkSchema = z
  .string()
  .trim()
  .min(1, "Add the link for this button")
  .max(PLACE_ACTION_URI_MAX, "That link is too long")
  .refine(isPublicHttpsUrl, "Use a public https link (it must start with https://)");

/** Stored proposal for a GBP_PLACE_ACTION_LINK action: what the owner asked to add. */
export const placeActionPayloadSchema = z.object({
  placeActionType: z.enum(GBP_PLACE_ACTION_TYPES),
  uri: linkSchema,
});
export type PlaceActionPayload = z.infer<typeof placeActionPayloadSchema>;

/** Frozen snapshot the worker may send; `linkName` is set once Google created the link. */
export const approvedPlaceActionSchema = placeActionPayloadSchema.extend({
  linkName: z.string().min(1).max(300).optional(),
});
export type ApprovedPlaceAction = z.infer<typeof approvedPlaceActionSchema>;

/** The idempotency key for one link of one type and address on one business (so a double tap is one action). */
export function placeActionKey(businessId: string, placeActionType: string, uri: string): string {
  return `gbp.place_action:${businessId}:${placeActionType}:${normalizeUri(uri)}`;
}
