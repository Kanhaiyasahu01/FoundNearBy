import { GBP_MEDIA_UPLOAD_CATEGORIES, GBP_SINGLE_PHOTO_CATEGORIES, type GbpMediaCategory } from "@/server/channels/gbp/types";
import { AUTOPILOT_MIN_LEAD_MS, zonedDate, zonedWallTimeToUtc } from "@/server/posts/autopilot-model";

/** Most photos in one drip (the daily upload limit is 20, so a batch never uses all of it). */
export const DRIP_MAX_PHOTOS = 12;

/** How far apart the photos go out. */
export const DRIP_PACES = ["now", "daily", "every3days", "weekly"] as const;
export type DripPace = (typeof DRIP_PACES)[number];

/** What the owner sees for each pace. */
export const DRIP_PACE_LABEL: Record<DripPace, string> = {
  now: "All as soon as I approve",
  daily: "One a day",
  every3days: "One every 3 days",
  weekly: "One a week",
};

/** A pace that spreads photos over days; "now" has no schedule at all. */
export type ScheduledPace = Exclude<DripPace, "now">;

const PACE_DAYS: Record<ScheduledPace, number> = { daily: 1, every3days: 3, weekly: 7 };

/** The categories a drip offers: a listing has only one cover and one profile photo, so those are added one at a time. */
export const DRIP_CATEGORIES: readonly GbpMediaCategory[] = GBP_MEDIA_UPLOAD_CATEGORIES.filter(
  (category) => !GBP_SINGLE_PHOTO_CATEGORIES.includes(category)
);

/**
 * When each photo of a drip goes to Google: the first at the next `hour` (local time, at least an
 * hour away), then one every `pace` days at the same hour. Pure, and safe across daylight saving.
 */
export function planPhotoDrip(input: { count: number; pace: ScheduledPace; now: Date; hour: number; timeZone: string }): Date[] {
  const { count, pace, now, hour, timeZone } = input;
  let day = zonedDate(now, timeZone);
  const today = zonedWallTimeToUtc(day, hour, timeZone);
  const step = (ymd: { y: number; m: number; d: number }, days: number) => {
    const date = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days));
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  };
  if (today.getTime() < now.getTime() + AUTOPILOT_MIN_LEAD_MS) day = step(day, 1);

  const slots: Date[] = [];
  for (let i = 0; i < count; i += 1) {
    slots.push(zonedWallTimeToUtc(day, hour, timeZone));
    day = step(day, PACE_DAYS[pace]);
  }
  return slots;
}

export type DripPhoto = {
  url: string;
  category: GbpMediaCategory;
  /** The owner's private word for the photo, or null. Never sent to Google. */
  tag: string | null;
  /** A caption Google shows with the photo, or null. */
  caption: string | null;
};

/** Words the form offers as one-tap tags (the owner may type their own). */
export const SUGGESTED_TAGS = ["diwali", "offer", "product", "team", "shop", "festival", "new arrival"] as const;

/** Longest private tag. */
export const TAG_MAX = 30;
/** Longest public caption (Google allows much more; a short one reads better). */
export const CAPTION_MAX = 300;

/**
 * Tidy a tag: lowercase, letters, numbers, spaces and hyphens only, single spaces, at most 30
 * characters; null when nothing is left. Pure, so the same word always matches the same photos.
 */
export function normalizeTag(raw: string): string | null {
  const cleaned = raw
    .toLowerCase()
    // Letters, the marks that belong to them (Hindi vowel signs are marks), numbers, spaces, hyphens.
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TAG_MAX)
    .trim();
  return cleaned || null;
}

/**
 * Read the drip form: parallel `url` (the hosted address of an uploaded photo) and `category` fields
 * plus a `pace`. Every value is checked against what the form offered (https links, no repeats, the
 * drip's categories, the pace list), so a forged request cannot schedule anything the screen never
 * showed.
 */
export function parseDripForm(
  formData: FormData
): { ok: true; photos: DripPhoto[]; pace: DripPace } | { ok: false; error: string } {
  const urls = formData.getAll("url").map((v) => (typeof v === "string" ? v.trim() : ""));
  const categories = formData.getAll("category").map((v) => (typeof v === "string" ? v : ""));
  const tags = formData.getAll("tag").map((v) => (typeof v === "string" ? v : ""));
  const captions = formData.getAll("caption").map((v) => (typeof v === "string" ? v : ""));
  const pace = DRIP_PACES.find((p) => p === formData.get("pace"));
  if (!pace) return { ok: false, error: "Pick how often the photos go out" };
  if (urls.length === 0) return { ok: false, error: "Add at least one photo" };
  if (urls.length > DRIP_MAX_PHOTOS) return { ok: false, error: `Add up to ${DRIP_MAX_PHOTOS} photos at a time` };
  if (categories.length !== urls.length || new Set(urls).size !== urls.length) return { ok: false, error: "Check the photos and try again" };

  const photos: DripPhoto[] = [];
  for (let i = 0; i < urls.length; i += 1) {
    const category = DRIP_CATEGORIES.find((c) => c === categories[i]);
    if (!category || !/^https:\/\/\S+$/i.test(urls[i]) || urls[i].length > 2000) return { ok: false, error: "Check the photos and try again" };
    const caption = (captions[i] ?? "").replace(/\s+/g, " ").trim().slice(0, CAPTION_MAX);
    photos.push({ url: urls[i], category, tag: normalizeTag(tags[i] ?? ""), caption: caption || null });
  }
  return { ok: true, photos, pace };
}
