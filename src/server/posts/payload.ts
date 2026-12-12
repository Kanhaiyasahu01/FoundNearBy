import { z } from "zod";
import { buttonAgrees, postButtonSchema } from "@/server/posts/button";

/** Soft max for a Google local post summary (UTF-8 characters). */
export const LOCAL_POST_SUMMARY_MAX = 1500;

const optionalHttpsUrl = z
  .union([z.string().trim().url().max(2048), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

/** Public photo URL Google will fetch: https only, bounded length. */
const httpsImageUrl = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((v) => v.toLowerCase().startsWith("https://"), "Photo link must start with https://");

/** Optional photo URL field, shared by every path that accepts one. */
export const optionalImageUrl = z
  .union([httpsImageUrl, z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

/** The Google resource name of a photo picked from the listing, so its fresh address is looked up when the post is sent. */
const optionalPhotoMediaName = z
  .union([z.string().trim().min(1).max(300), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

/**
 * Optional schedule: ISO datetime string (from `<input type="datetime-local">`
 * converted server-side). Null / omitted = send after approve as soon as jobs run.
 */
const optionalSchedule = z
  .union([z.string().datetime({ offset: true }), z.string().datetime(), z.null()])
  .optional()
  .nullable();

/**
 * Grouping metadata for a post series (content calendar). Pure labelling: it
 * never changes what is sent or who must approve it.
 */
const seriesFields = {
  seriesId: z.string().min(1).max(64).optional(),
  /** 1-based position inside the series. */
  seriesIndex: z.number().int().min(1).max(8).optional(),
  seriesTotal: z.number().int().min(1).max(8).optional(),
};

/** Google caps an event or offer title at 58 characters. */
export const POST_EVENT_TITLE_MAX = 58;
/** Offer coupon code length cap (Google's limit is 58). */
export const POST_COUPON_MAX = 58;
/** Offer terms length cap (Google's limit is 5000). */
export const POST_TERMS_MAX = 5000;

/** Topic types a post can have; EVENT and OFFER carry owner-typed facts. */
export const postTopicSchema = z.enum(["STANDARD", "EVENT", "OFFER"]);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Pick a real date");
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const optionalTime = z
  .union([clockTime, z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));
const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

/** When an event or offer runs. Dates and wall-clock times, no timezone (as Google stores them). */
export const postEventSchema = z
  .object({
    title: z.string().trim().min(1, "Give it a title").max(POST_EVENT_TITLE_MAX),
    startDate: isoDate,
    startTime: optionalTime,
    endDate: isoDate,
    endTime: optionalTime,
  })
  .refine(
    (e) =>
      `${e.endDate}T${e.endTime ?? "23:59"}` >=
      `${e.startDate}T${e.startTime ?? "00:00"}`,
    { message: "The end can't be before the start", path: ["endDate"] }
  );
export type PostEvent = z.infer<typeof postEventSchema>;

/** Owner-supplied offer details. Everything optional; never invented. */
export const postOfferSchema = z.object({
  couponCode: optionalText(POST_COUPON_MAX),
  redeemUrl: z
    .union([httpsImageUrl, z.literal(""), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  terms: optionalText(POST_TERMS_MAX),
});
export type PostOffer = z.infer<typeof postOfferSchema>;

/**
 * Topic and its facts must agree: EVENT and OFFER need an event; a plain
 * update has neither; only OFFER carries offer details.
 */
function topicFactsAgree(v: {
  topicType: "STANDARD" | "EVENT" | "OFFER";
  event?: unknown;
  offer?: unknown;
}): boolean {
  if (v.topicType === "STANDARD") return !v.event && !v.offer;
  if (!v.event) return false;
  return v.topicType === "OFFER" || !v.offer;
}

/** Stored proposal for a GBP_LOCAL_POST action. */
export const localPostPayloadSchema = z.object({
  summary: z.string().trim().min(1).max(LOCAL_POST_SUMMARY_MAX),
  /** The button's link. With no `callToActionType` it is a Learn more button (older posts). */
  callToActionUrl: optionalHttpsUrl,
  /** Which button the post carries (Call, Book, Order, Shop, Sign up, Learn more); absent on older posts. */
  callToActionType: postButtonSchema.nullish().transform((v) => v ?? null),
  topicType: postTopicSchema.default("STANDARD"),
  /** Required for EVENT and OFFER. */
  event: postEventSchema.nullish().transform((v) => v ?? null),
  /** Only for OFFER. */
  offer: postOfferSchema.nullish().transform((v) => v ?? null),
  /** Optional photo (public https URL, from an upload or a pasted link). */
  imageUrl: optionalImageUrl,
  /** Set when the photo is one already on the listing (its Google name). */
  photoMediaName: optionalPhotoMediaName,
  /** The agent wanted a photo for this post and found none: the owner is asked to add one. */
  photoWanted: z.boolean().optional(),
  /** What kind of photo fits ("diwali offer"), shown with the request. */
  photoHint: z.string().trim().max(60).nullable().optional(),
  /** When set in the future, apply job is delayed until this instant (UTC). */
  scheduledFor: optionalSchedule,
  /** Who wrote the text. "agent" is a draft the owner must still approve. */
  proposedBy: z.enum(["agent", "owner"]).optional(),
  ...seriesFields,
}).refine(topicFactsAgree, {
  message: "An offer or event needs its title and dates",
  path: ["event"],
}).refine((v) => buttonAgrees({ type: v.callToActionType, url: v.callToActionUrl }), {
  message: "Check the post button and its link",
  path: ["callToActionType"],
});
export type LocalPostPayload = z.infer<typeof localPostPayloadSchema>;

/** Frozen snapshot the worker may send. */
export const approvedLocalPostSchema = z.object({
  summary: z.string().trim().min(1).max(LOCAL_POST_SUMMARY_MAX),
  callToActionUrl: z.string().url().max(2048).nullable(),
  /** Frozen with the text. Absent on older rows, where a link alone means Learn more. */
  callToActionType: postButtonSchema.nullish().transform((v) => v ?? null),
  /** Absent topic on older rows means STANDARD. */
  topicType: postTopicSchema.default("STANDARD"),
  event: postEventSchema.nullish().transform((v) => v ?? null),
  offer: postOfferSchema.nullish().transform((v) => v ?? null),
  /** Frozen with the text so the owner approves exactly this photo. Absent on older rows. */
  imageUrl: httpsImageUrl.nullable().optional(),
  /** The photo's Google name when it came from the listing; its fresh address is looked up just before sending. */
  photoMediaName: z.string().min(1).max(300).nullable().optional(),
  scheduledFor: z.string().datetime().nullable().optional(),
  ...seriesFields,
  /** Set after createLocalPost succeeds; used by verify. */
  postName: z.string().min(1).optional(),
}).refine(topicFactsAgree, {
  message: "An offer or event needs its title and dates",
  path: ["event"],
}).refine((v) => buttonAgrees({ type: v.callToActionType, url: v.callToActionUrl }), {
  message: "Check the post button and its link",
  path: ["callToActionType"],
});
export type ApprovedLocalPost = z.infer<typeof approvedLocalPostSchema>;

/**
 * Parse datetime-local (no timezone) or ISO into a UTC Date, or null when empty.
 * Rejects times more than 90 days ahead.
 */
export function parsePostScheduleInput(
  raw: FormDataEntryValue | null,
  now = new Date()
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return { ok: true, value: null };
  }
  const trimmed = raw.trim();
  // datetime-local → treat as local wall time by appending Z only if already ISO;
  // browsers send "YYYY-MM-DDTHH:mm" without offset — interpret as local.
  const asDate = trimmed.includes("Z") || /[+-]\d{2}:\d{2}$/.test(trimmed)
    ? new Date(trimmed)
    : new Date(trimmed);
  if (Number.isNaN(asDate.getTime())) {
    return { ok: false, error: "Pick a valid date and time" };
  }
  if (asDate.getTime() < now.getTime() - 60_000) {
    return { ok: false, error: "Schedule must be in the future" };
  }
  const max = now.getTime() + 90 * 24 * 60 * 60 * 1000;
  if (asDate.getTime() > max) {
    return { ok: false, error: "Schedule within the next 90 days" };
  }
  return { ok: true, value: asDate.toISOString() };
}
