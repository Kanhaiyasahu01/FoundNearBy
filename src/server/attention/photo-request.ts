import type { AttentionItem } from "@/server/attention/feed";

/**
 * "AI asks for a photo when it needs one" (owner, 2026-11-26): the owner uploads photos, and the app asks, at
 * most ONE request at a time, when a photo is really wanted. Pure: no database, so the rules are easy to test.
 */

/** The owner can only act on a photo request through one of two doors. */
export type PhotoRequest = {
  /** "post": a waiting post asked for a photo. "profile": the Google profile has too few or no recent photos. */
  source: "post" | "profile";
  title: string;
  detail: string;
  href: string;
};

/** A feed row for a photo request. After failures, verification, changes and enquiries; ahead of the weekly nudge. */
export function photoRequestItem(businessId: string, request: PhotoRequest, createdAt: Date): AttentionItem {
  return {
    id: `add-photo:${businessId}`,
    kind: "add_photo",
    title: request.title,
    detail: request.detail,
    href: request.href,
    priority: request.source === "post" ? 25 : 32,
    status: "AWAITING_APPROVAL",
    statusLabel: "Photo",
    starRating: null,
    createdAt,
  };
}

/**
 * Add the profile's own photo request to a loaded feed, unless a photo request is already there (a waiting post
 * wins). Pure; the feed is sorted again by the caller's own order (priority, then newest).
 */
export function withProfilePhotoRequest(
  items: readonly AttentionItem[],
  businessId: string,
  profileTask: { id: string; title: string; detail: string; href: string } | null,
  now: Date
): AttentionItem[] {
  if (items.some((item) => item.kind === "add_photo")) return [...items];
  const request = pickPhotoRequest({ post: null, profileTask });
  if (!request) return [...items];
  return [...items, photoRequestItem(businessId, request, now)].sort(
    (a, b) => a.priority - b.priority || b.createdAt.getTime() - a.createdAt.getTime()
  );
}

/**
 * The photo rule that makes the app ask for photos of the business itself: too few photos on the profile. A STALE
 * profile ("no recent photo") is NOT here: the weekly plan's "Add a photo" habit in This week already asks for it,
 * and the owner's complaint was the same to-do shown twice.
 */
export const PHOTO_TASK_IDS: readonly string[] = ["photo_count"];

/**
 * A post waiting for the owner that the agent wanted a photo for and still has none (neither an uploaded one nor
 * one already on the profile). The owner may still approve it without a photo; this only asks.
 */
export function postWantsPhoto(type: string, payload: unknown): boolean {
  if (type !== "GBP_LOCAL_POST") return false;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const p = payload as { photoWanted?: unknown; imageUrl?: unknown; photoMediaName?: unknown };
  return p.photoWanted === true && !p.imageUrl && !p.photoMediaName;
}

/** What kind of photo the post wants, in the agent's words ("diwali offer"), or null. */
export function postPhotoHint(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const hint = (payload as { photoHint?: unknown }).photoHint;
  return typeof hint === "string" && hint.trim() ? hint.trim().slice(0, 60) : null;
}

/**
 * The single photo request to show, or null. A post that is waiting for a photo comes first, because the owner can
 * finish it in one step; otherwise the profile's own photo task (no recent photo, or too few) asks for one.
 * Never more than one, so photos cannot crowd out the things that are urgent.
 */
export function pickPhotoRequest(input: {
  /** The newest waiting post that wants a photo, if any. */
  post: { actionId: string; hint: string | null } | null;
  /** The profile's open photo task from the Visibility score, if any. */
  profileTask: { id: string; title: string; detail: string; href: string } | null;
}): PhotoRequest | null {
  if (input.post) {
    return {
      source: "post",
      title: "A post is waiting for a photo",
      detail: input.post.hint
        ? `Add a photo (${input.post.hint}) so the post looks its best.`
        : "Add a photo so the post looks its best, or approve it without one.",
      href: `/actions/${input.post.actionId}`,
    };
  }
  if (input.profileTask) {
    return {
      source: "profile",
      title: "Add more photos of your business",
      detail: "Profiles with plenty of photos get chosen more often. Take a few on your phone and add them.",
      href: input.profileTask.href,
    };
  }
  return null;
}
