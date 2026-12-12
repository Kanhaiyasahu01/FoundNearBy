import type {
  WireLocalPost,
  WireLocation,
  WireMediaItem,
  WirePerformanceMultiSeries,
  WireReview,
} from "@/server/channels/gbp/wire/schemas";
import type { z } from "zod";
import {
  GBP_PLACE_ACTION_TYPES,
  type GbpLocalPost,
  type GbpLocation,
  type GbpMediaItem,
  type GbpPlaceActionLink,
  type GbpPlaceActionType,
  type GbpPostEvent,
  type GbpPostOffer,
  type GbpPerformanceMetricId,
  type GbpPerformanceMetricTotal,
  type GbpPerformanceRange,
  type GbpPerformanceSnapshot,
  type GbpRegularHours,
  type GbpReview,
  type GbpStarRating,
  type GbpTimeOfDay,
  type GbpVerificationState,
  type GbpWeekday,
} from "@/server/channels/gbp/types";
import type { wirePlaceActionLinkSchema } from "@/server/channels/gbp/wire/schemas";

const STAR_MAP = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
} as const satisfies Record<string, GbpStarRating>;

const WEEKDAYS = new Set<string>([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
]);

const PERFORMANCE_METRICS = new Set<string>([
  "CALL_CLICKS",
  "WEBSITE_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
]);

/** Trim and turn blanks into null so domain fields are never empty strings. */
function clean(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Trim, drop blanks, and de-duplicate case-insensitively, keeping order. */
function uniqueNames(values: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const name = clean(value);
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      result.push(name);
    }
  }
  return result;
}

type WireServiceItem = NonNullable<WireLocation["serviceItems"]>[number];

/**
 * Display names of service items: a free-form item carries its own label, and a structured
 * (predefined) item is resolved through the service types of the listing's categories (primary
 * AND additional). An id that matches no category service type is left out rather than shown
 * as a raw id. Pure.
 */
export function serviceNamesFromItems(
  items: readonly WireServiceItem[] | undefined,
  categories: WireLocation["categories"]
): string[] {
  const typeNames = new Map<string, string>();
  const knownTypes = [
    ...(categories?.primaryCategory?.serviceTypes ?? []),
    ...(categories?.additionalCategories ?? []).flatMap((c) => c.serviceTypes ?? []),
  ];
  for (const type of knownTypes) {
    if (type.serviceTypeId && clean(type.displayName)) {
      typeNames.set(type.serviceTypeId, clean(type.displayName) as string);
    }
  }
  return uniqueNames(
    (items ?? []).map((item) =>
      item.freeFormServiceItem
        ? item.freeFormServiceItem.label?.displayName
        : typeNames.get(item.structuredServiceItem?.serviceTypeId ?? "")
    )
  );
}

/**
 * The services in Google's unreviewed update that the owner's own list lacks, as display names.
 * Case-insensitive; empty when Google changed no services. Pure.
 */
export function googleAddedServices(
  wire: Pick<WireLocation, "serviceItems" | "categories">,
  googleUpdated: GoogleUpdatedInput | null | undefined
): string[] {
  if (!googleUpdated?.serviceItems) return [];
  const own = new Set(serviceNamesFromItems(wire.serviceItems, wire.categories).map((name) => name.toLowerCase()));
  return serviceNamesFromItems(googleUpdated.serviceItems, wire.categories).filter((name) => !own.has(name.toLowerCase()));
}

/** What `getGoogleUpdated` found, as far as the location mapping needs it. */
export type GoogleUpdatedInput = {
  /** Fields that differ (the `diffMask`), for example `serviceItems`. */
  fields: readonly string[];
  /** The published service items among them, when `serviceItems` differs. */
  serviceItems: readonly WireServiceItem[] | undefined;
};

/**
 * Turn Google's Voice of Merchant state into the owner-facing kind. The four reason fields are
 * mutually exclusive; a listing with voice of merchant needs none of them. A false boolean is
 * left out of Google's JSON, so a response with no reason and no `hasVoiceOfMerchant` is read as
 * "not in good standing, reason unknown", never as verified. Pure.
 */
export function toVerificationState(
  wire: {
    hasVoiceOfMerchant?: boolean;
    hasBusinessAuthority?: boolean;
    waitForVoiceOfMerchant?: object;
    verify?: { hasPendingVerification?: boolean };
    resolveOwnershipConflict?: object;
    complyWithGuidelines?: { recommendationReason?: string };
  }
): GbpVerificationState {
  const authority = wire.hasBusinessAuthority ?? null;
  if (wire.hasVoiceOfMerchant === true) return { kind: "verified", hasBusinessAuthority: authority };
  if (wire.verify) {
    return {
      kind: wire.verify.hasPendingVerification === true ? "verification_pending" : "needs_verification",
      hasBusinessAuthority: authority,
    };
  }
  if (wire.waitForVoiceOfMerchant) return { kind: "under_review", hasBusinessAuthority: authority };
  if (wire.resolveOwnershipConflict) return { kind: "duplicate", hasBusinessAuthority: authority };
  if (wire.complyWithGuidelines) {
    return {
      kind: wire.complyWithGuidelines.recommendationReason === "BUSINESS_LOCATION_DISABLED" ? "disabled" : "suspended",
      hasBusinessAuthority: authority,
    };
  }
  return { kind: "unknown", hasBusinessAuthority: authority };
}

function asWeekday(raw: string | undefined): GbpWeekday | null {
  const day = raw?.trim().toUpperCase();
  if (!day || !WEEKDAYS.has(day)) return null;
  return day as GbpWeekday;
}

/**
 * Accept `"09:00"` or `{ hours, minutes }` from Google/sandbox wire. Google omits a zero (so midnight
 * is `{}`) and writes the end of the day as 24: a listing open 24 hours is open `{}` to close
 * `{ hours: 24 }`. A CLOSING time may therefore be 24:00 (`endOfDay`); an opening time never is.
 */
function asTimeOfDay(
  raw: string | { hours?: number; minutes?: number } | undefined,
  endOfDay = false
): GbpTimeOfDay | null {
  if (raw == null) return null;
  const maxHours = endOfDay ? 24 : 23;
  let hours: number;
  let minutes: number;
  if (typeof raw === "string") {
    const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
    if (!match) return null;
    hours = Number(match[1]);
    minutes = Number(match[2]);
  } else {
    hours = raw.hours ?? 0;
    minutes = raw.minutes ?? 0;
  }
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > maxHours || minutes < 0 || minutes > 59) return null;
  // 24:00 is the end of the day, never 24:30.
  if (hours === 24 && minutes !== 0) return null;
  return { hours, minutes };
}

/** Map wire `regularHours` into domain hours; drop incomplete periods. */
export function toGbpRegularHours(
  wire: WireLocation["regularHours"]
): GbpRegularHours | null {
  const periods = [];
  for (const period of wire?.periods ?? []) {
    const openDay = asWeekday(period.openDay);
    const closeDay = asWeekday(period.closeDay);
    const openTime = asTimeOfDay(period.openTime);
    const closeTime = asTimeOfDay(period.closeTime, true);
    if (!openDay || !closeDay || !openTime || !closeTime) continue;
    periods.push({ openDay, closeDay, openTime, closeTime });
  }
  return periods.length > 0 ? { periods } : null;
}

/** Map Google's category block; entries without an id cannot be written back, so they are dropped. */
function toCategorySet(
  wire: WireLocation["categories"]
): GbpLocation["categories"] {
  const toCategory = (c?: { name?: string; displayName?: string }) => {
    const id = clean(c?.name);
    return id ? { id, displayName: clean(c?.displayName) ?? id } : null;
  };
  const seen = new Set<string>();
  const additional = (wire?.additionalCategories ?? []).flatMap((c) => {
    const category = toCategory(c);
    if (!category || seen.has(category.id)) return [];
    seen.add(category.id);
    return [category];
  });
  return { primary: toCategory(wire?.primaryCategory), additional };
}

/**
 * Map one Google-shaped location to the provider-neutral domain type. Shared by
 * every provider that speaks the Google wire format, so the sandbox and real
 * Google can never drift apart in how fields are interpreted.
 *
 * Verification comes from `metadata.hasVoiceOfMerchant`. Google's JSON OMITS a false boolean, so
 * when Google sent a `metadata` block (it carries the place id) but no `hasVoiceOfMerchant`, the
 * listing is NOT verified: found on the real account (a verified listing sends `true`, an
 * unverified one sends the block without the field). With no `metadata` block at all the status
 * stays `unknown` rather than being guessed.
 */
export function toGbpLocation(
  accountName: string,
  wire: WireLocation,
  googleUpdated?: GoogleUpdatedInput | null
): GbpLocation {
  const address = wire.storefrontAddress;
  const lines = (address?.addressLines ?? [])
    .map((line) => line.trim())
    .filter(Boolean);
  const hasAddress =
    Boolean(address) &&
    (lines.length > 0 || Boolean(clean(address?.locality)));

  const voice = wire.metadata?.hasVoiceOfMerchant;

  return {
    resourceName: wire.name,
    accountName,
    title: clean(wire.title) ?? "Untitled location",
    primaryCategory: clean(wire.categories?.primaryCategory?.displayName),
    categories: toCategorySet(wire.categories),
    address: hasAddress
      ? {
          lines,
          locality: clean(address?.locality),
          region: clean(address?.administrativeArea),
          postalCode: clean(address?.postalCode),
        }
      : null,
    primaryPhone: clean(wire.phoneNumbers?.primaryPhone),
    websiteUri: clean(wire.websiteUri),
    description: clean(wire.profile?.description),
    regularHours: toGbpRegularHours(wire.regularHours),
    serviceAreaPlaces: uniqueNames(
      (wire.serviceArea?.places?.placeInfos ?? []).map(
        (place) => place.placeName
      )
    ),
    // What the listing shows on Google: the owner's own services plus any Google published
    // that the owner has not reviewed yet (ADR 0031: Google leads).
    serviceNames: uniqueNames([
      ...serviceNamesFromItems(wire.serviceItems, wire.categories),
      ...serviceNamesFromItems(googleUpdated?.serviceItems, wire.categories),
    ]),
    unreviewedGoogleUpdates: (googleUpdated?.fields ?? []).filter((field) => field !== "metadata"),
    googleAddedServiceNames: googleAddedServices(wire, googleUpdated),
    predefinedServiceNames: uniqueNames(
      (wire.categories?.primaryCategory?.serviceTypes ?? []).map(
        (type) => type.displayName
      )
    ),
    canModifyServices: wire.metadata?.canModifyServiceList ?? null,
    verification:
      voice === true
        ? "verified"
        : voice === false || wire.metadata !== undefined
          ? "unverified"
          : "unknown",
    placeId: clean(wire.metadata?.placeId),
    // Present only when Google supplied them (absent, not null, so nothing that compares listings changes).
    ...(wire.latlng ? { latlng: { lat: wire.latlng.latitude, lng: wire.latlng.longitude } } : {}),
    ...(clean(wire.languageCode) ? { languageCode: clean(wire.languageCode) as string } : {}),
    ...(clean(address?.regionCode) ? { regionCode: clean(address?.regionCode) as string } : {}),
  };
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

type WireEvent = NonNullable<WireLocalPost["event"]>;

/** Google `Date` to `YYYY-MM-DD`. */
function fromWireDate(
  d: { year: number; month: number; day: number } | undefined
): string | null {
  return d ? `${String(d.year).padStart(4, "0")}-${pad2(d.month)}-${pad2(d.day)}` : null;
}

/** Google `TimeOfDay` to `HH:mm`; null when the post has no clock time. */
function fromWireTime(
  t: { hours?: number; minutes?: number } | undefined
): string | null {
  return t && t.hours !== undefined ? `${pad2(t.hours)}:${pad2(t.minutes ?? 0)}` : null;
}

/** Map a wire event; null unless it has a title and both dates (never guess a schedule). */
export function toGbpPostEvent(wire: WireEvent | undefined): GbpPostEvent | null {
  const title = clean(wire?.title);
  const startDate = fromWireDate(wire?.schedule?.startDate);
  const endDate = fromWireDate(wire?.schedule?.endDate);
  if (!title || !startDate || !endDate) return null;
  return {
    title,
    startDate,
    startTime: fromWireTime(wire?.schedule?.startTime),
    endDate,
    endTime: fromWireTime(wire?.schedule?.endTime),
  };
}

/** Map a wire offer; null when it carries no details at all. */
export function toGbpPostOffer(wire: WireLocalPost["offer"]): GbpPostOffer | null {
  const offer = {
    couponCode: clean(wire?.couponCode),
    redeemUrl: clean(wire?.redeemOnlineUrl),
    terms: clean(wire?.termsConditions),
  };
  return offer.couponCode || offer.redeemUrl || offer.terms ? offer : null;
}

function toWireDate(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

function toWireTime(hhmm: string): { hours: number; minutes: number } {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return { hours, minutes };
}

/** Domain event to the v4 `event` object (dates and optional times, no timezone). */
export function toWireEvent(event: GbpPostEvent): Record<string, unknown> {
  return {
    title: event.title,
    schedule: {
      startDate: toWireDate(event.startDate),
      ...(event.startTime ? { startTime: toWireTime(event.startTime) } : {}),
      endDate: toWireDate(event.endDate),
      ...(event.endTime ? { endTime: toWireTime(event.endTime) } : {}),
    },
  };
}

/** Domain offer to the v4 `offer` object; blank fields are omitted. */
export function toWireOffer(offer: GbpPostOffer): Record<string, unknown> {
  return {
    ...(offer.couponCode ? { couponCode: offer.couponCode } : {}),
    ...(offer.redeemUrl ? { redeemOnlineUrl: offer.redeemUrl } : {}),
    ...(offer.terms ? { termsConditions: offer.terms } : {}),
  };
}

/**
 * Map a v4 localPosts resource to the domain post type.
 */
export function toGbpLocalPost(wire: WireLocalPost): GbpLocalPost {
  return {
    name: wire.name,
    summary: clean(wire.summary),
    topicType: clean(wire.topicType) ?? "STANDARD",
    callToActionUrl: clean(wire.callToAction?.url),
    callToActionType: clean(wire.callToAction?.actionType),
    imageUrl:
      clean(wire.media?.[0]?.sourceUrl) ?? clean(wire.media?.[0]?.googleUrl),
    event: toGbpPostEvent(wire.event),
    offer: toGbpPostOffer(wire.offer),
    createTime: clean(wire.createTime),
    updateTime: clean(wire.updateTime),
    state: clean(wire.state),
  };
}

/**
 * Map a v4 mediaItems resource to the domain media type.
 */
export function toGbpMediaItem(wire: WireMediaItem): GbpMediaItem {
  return {
    name: wire.name,
    mediaFormat: clean(wire.mediaFormat) ?? "PHOTO",
    sourceUrl: clean(wire.sourceUrl),
    googleUrl: clean(wire.googleUrl),
    thumbnailUrl: clean(wire.thumbnailUrl),
    description: clean(wire.description),
    createTime: clean(wire.createTime),
    category: clean(wire.locationAssociation?.category),
    hasAttribution: wire.attribution !== undefined,
  };
}

/**
 * Map one Google-shaped review to the provider-neutral domain type. Shared by
 * sandbox and Google so star enums and missing replies never diverge.
 */
export function toGbpReview(wire: WireReview): GbpReview {
  const reviewId =
    clean(wire.reviewId) ??
    wire.name.split("/").pop() ??
    wire.name;
  return {
    name: wire.name,
    reviewId,
    starRating: wire.starRating ? STAR_MAP[wire.starRating] : null,
    comment: clean(wire.comment),
    reviewerDisplayName: clean(wire.reviewer?.displayName),
    createTime: clean(wire.createTime),
    updateTime: clean(wire.updateTime),
    replyComment: clean(wire.reviewReply?.comment),
    replyUpdateTime: clean(wire.reviewReply?.updateTime),
  };
}

/**
 * Sum daily Performance series into domain metric totals. Unknown metric ids
 * are ignored so a new Google enum cannot break the mapper.
 */
export function toGbpPerformanceSnapshot(input: {
  locationResourceName: string;
  range: GbpPerformanceRange;
  wire: WirePerformanceMultiSeries;
  requested: readonly GbpPerformanceMetricId[];
}): GbpPerformanceSnapshot {
  const totals = new Map<GbpPerformanceMetricId, number>();
  for (const metric of input.requested) totals.set(metric, 0);

  for (const multi of input.wire.multiDailyMetricTimeSeries ?? []) {
    for (const series of multi.dailyMetricTimeSeries ?? []) {
      const id = series.dailyMetric?.trim();
      if (!id || !PERFORMANCE_METRICS.has(id)) continue;
      const metric = id as GbpPerformanceMetricId;
      if (!totals.has(metric)) continue;
      let sum = totals.get(metric) ?? 0;
      for (const point of series.timeSeries?.datedValues ?? []) {
        const n = Number(point.value ?? 0);
        if (Number.isFinite(n)) sum += n;
      }
      totals.set(metric, sum);
    }
  }

  const metrics: GbpPerformanceMetricTotal[] = input.requested.map(
    (metric) => ({
      metric,
      total: totals.get(metric) ?? 0,
    })
  );

  return {
    locationResourceName: input.locationResourceName,
    range: input.range,
    metrics,
  };
}

/** A link type Google sent, or null when it is not one of the seven we know (so it is skipped, never guessed). */
export function toPlaceActionType(raw: string): GbpPlaceActionType | null {
  return (GBP_PLACE_ACTION_TYPES as readonly string[]).includes(raw) ? (raw as GbpPlaceActionType) : null;
}

/**
 * Map a Place Actions link to the domain type. A link of a type we do not know, or one that is
 * disabled, is skipped: it is not something the owner can see or act on here.
 */
export function toPlaceActionLink(
  wire: z.infer<typeof wirePlaceActionLinkSchema>
): GbpPlaceActionLink | null {
  const type = toPlaceActionType(wire.placeActionType);
  if (!type || wire.isDisabled) return null;
  return {
    name: wire.name,
    placeActionType: type,
    uri: wire.uri,
    isPreferred: wire.isPreferred === true,
    isEditable: wire.isEditable === true,
    providerType: wire.providerType ?? null,
  };
}
