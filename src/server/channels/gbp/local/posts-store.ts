import "server-only";

import { GbpApiError } from "@/server/channels/gbp/errors";
import type {
  GbpLocalPost,
  GbpLocalPostCreate,
} from "@/server/channels/gbp/types";

/** In-memory local posts for the offline provider (process lifetime). */
const byLocation = new Map<string, GbpLocalPost[]>();

let seq = 0;

function locationKey(locationResourceName: string): string {
  return locationResourceName.replace(/^\/+/, "");
}

/**
 * Create a STANDARD post under a location in the local replica store.
 * Not shared across processes; for tests and offline E2E only.
 */
export function localCreatePost(
  locationResourceName: string,
  input: GbpLocalPostCreate
): GbpLocalPost {
  const parent = locationKey(locationResourceName);
  const id = `localPost_${++seq}`;
  const name = parent.startsWith("accounts/")
    ? `${parent}/localPosts/${id}`
    : `accounts/local/locations/local/localPosts/${id}`;
  const now = new Date().toISOString();
  const topic = input.topicType ?? "STANDARD";
  const link = input.callToActionUrl?.trim() || null;
  // The same rules as Google: a link with no type is Learn more; CALL has no link; every other button
  // needs one; the button is ignored on an OFFER post.
  const buttonType = input.callToActionType ?? (link ? "LEARN_MORE" : null);
  if (buttonType && buttonType !== "CALL" && topic !== "OFFER" && !link) {
    throw new GbpApiError("This post button needs a link", null);
  }
  const hasButton = buttonType !== null && topic !== "OFFER";
  const post: GbpLocalPost = {
    name,
    summary: input.summary.trim(),
    topicType: topic,
    callToActionUrl: hasButton && buttonType !== "CALL" ? link : null,
    callToActionType: hasButton ? buttonType : null,
    imageUrl: input.imageUrl?.trim() || null,
    event: input.event ?? null,
    offer: input.offer ?? null,
    createTime: now,
    updateTime: now,
    state: "LIVE",
  };
  const list = byLocation.get(parent) ?? [];
  list.unshift(post);
  byLocation.set(parent, list);
  return post;
}

/** Read one post by full name from the local store. */
export function localGetPost(postName: string): GbpLocalPost | null {
  for (const list of byLocation.values()) {
    const hit = list.find((p) => p.name === postName);
    if (hit) return hit;
  }
  return null;
}

/** Newest-first posts for a location (bounded). */
export function localListPosts(
  locationResourceName: string,
  take = 20
): readonly GbpLocalPost[] {
  const list = byLocation.get(locationKey(locationResourceName)) ?? [];
  return list.slice(0, take);
}

/** Test helper: wipe the in-memory posts store. */
export function resetLocalPostsStore(): void {
  byLocation.clear();
  seq = 0;
}
