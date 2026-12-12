import { GBP_SINGLE_PHOTO_CATEGORIES, type GbpMediaItem } from "@/server/channels/gbp/types";
import type { ApprovedMediaCreate } from "@/server/media/payload";

/** True for a cover or profile photo: a listing has only one of each. */
export function isSinglePhotoCategory(category: string | undefined | null): boolean {
  return GBP_SINGLE_PHOTO_CATEGORIES.some((single) => single === category);
}

/**
 * Does Google show the photo we sent? An ordinary photo is there when its name
 * can be read back. A cover or profile photo is different: a profile photo keeps
 * one fixed name, so reading that name proves nothing (the OLD photo would pass).
 * For those, the photo Google shows must have CHANGED from what was there when we
 * sent ours; when nothing was there before, its existence is enough. Pure.
 */
export function photoIsOnGoogle(
  approved: Pick<ApprovedMediaCreate, "category" | "previousGoogleUrl">,
  remote: GbpMediaItem | null
): boolean {
  if (!remote) return false;
  if (!isSinglePhotoCategory(approved.category)) return true;
  if (approved.previousGoogleUrl === null || approved.previousGoogleUrl === undefined) return true;
  return remote.googleUrl !== null && remote.googleUrl !== approved.previousGoogleUrl;
}
