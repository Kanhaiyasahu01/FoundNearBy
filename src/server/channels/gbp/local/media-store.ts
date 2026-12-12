import "server-only";

import { GbpUnsupportedError } from "@/server/channels/gbp/errors";
import type {
  GbpMediaCreate,
  GbpMediaItem,
} from "@/server/channels/gbp/types";

/** In-memory media for local + sandbox mock backends (process lifetime). */
const byLocation = new Map<string, GbpMediaItem[]>();

let seq = 0;

function locationKey(locationResourceName: string): string {
  return locationResourceName.replace(/^\/+/, "");
}

/**
 * Create a PHOTO media item under a location in the mock store.
 * Not shared across processes; for offline / sandbox-gap E2E only.
 */
export function localCreateMedia(
  locationResourceName: string,
  input: GbpMediaCreate
): GbpMediaItem {
  // The local replica holds links only: it never pretends to take a photo's bytes.
  if (input.sourceUrl === undefined) {
    throw new GbpUnsupportedError("This backend cannot take a photo upload, only a link");
  }
  const parent = locationKey(locationResourceName);
  const id = `media_${++seq}`;
  const name = parent.startsWith("accounts/")
    ? `${parent}/media/${id}`
    : `accounts/local/locations/local/media/${id}`;
  const now = new Date().toISOString();
  const sourceUrl = input.sourceUrl.trim();
  const item: GbpMediaItem = {
    name,
    mediaFormat: input.mediaFormat,
    sourceUrl,
    googleUrl: sourceUrl,
    thumbnailUrl: sourceUrl,
    description: input.description?.trim() || null,
    createTime: now,
    category: input.category ?? "ADDITIONAL",
    hasAttribution: false,
  };
  const list = byLocation.get(parent) ?? [];
  list.unshift(item);
  byLocation.set(parent, list);
  return item;
}

/** Read one media item by full name from the mock store. */
export function localGetMedia(mediaName: string): GbpMediaItem | null {
  for (const list of byLocation.values()) {
    const hit = list.find((m) => m.name === mediaName);
    if (hit) return hit;
  }
  return null;
}

/** Newest-first media for a location (bounded). */
export function localListMedia(
  locationResourceName: string,
  take = 40
): readonly GbpMediaItem[] {
  const list = byLocation.get(locationKey(locationResourceName)) ?? [];
  return list.slice(0, take);
}

/** Delete one media item; returns true when a row was removed. */
export function localDeleteMedia(mediaName: string): boolean {
  for (const [key, list] of byLocation.entries()) {
    const next = list.filter((m) => m.name !== mediaName);
    if (next.length !== list.length) {
      byLocation.set(key, next);
      return true;
    }
  }
  return false;
}

/** Test helper: wipe the in-memory media store. */
export function resetLocalMediaStore(): void {
  byLocation.clear();
  seq = 0;
}
