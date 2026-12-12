/**
 * Provider-independent Google Business Profile domain types.
 *
 * Product code (onboarding import, profile, later reviews/performance) only
 * ever sees these shapes. Wire formats (Google or sandbox JSON) are mapped to
 * them inside the adapter layer, so swapping providers never touches product
 * logic.
 */

/**
 * Which backend serves GBP data. Selected by `GBP_PROVIDER`. `local` is the
 * offline in-process replica, `sandbox` the hosted GBP Sandbox, `google` the
 * real API. Only `google` is real; the other two are test data.
 */
export type GbpProviderId = "local" | "sandbox" | "google";

/** Whether a provider can do something at all (not whether FoundNearBy has built the UI for it). */
export type GbpCapability = "supported" | "unsupported";

/**
 * Capability matrix per provider. UI and domain code consult this instead of
 * branching on the provider id, so a sandbox gap never reads as a Google gap.
 */
export type GbpCapabilities = {
  readProfile: GbpCapability;
  writeProfile: GbpCapability;
  reviews: GbpCapability;
  reviewReplies: GbpCapability;
  performance: GbpCapability;
  posts: GbpCapability;
  /** A local post may carry one photo (`media[].sourceUrl` on the Google wire). */
  postMedia: GbpCapability;
  /** A local post may be an EVENT or OFFER (structured `event` / `offer` on the wire). */
  postEvents: GbpCapability;
  media: GbpCapability;
  /** Read a listing's categories and search Google's category list (writing needs `writeProfile`). */
  categories: GbpCapability;
  /** Read a listing's services and add free-form ones (writing also needs `writeProfile`). */
  services: GbpCapability;
  /** Read a listing's attributes and which ones its category allows, and update them. */
  attributes: GbpCapability;
  /** Read which booking and ordering link types Google offers a listing, and add a link (Place Actions API). */
  placeActions: GbpCapability;
};

/**
 * The booking and ordering link types Google defines (Place Actions API). Which of them one listing may
 * have is decided by Google at run time (`listPlaceActionTypes`); most listings are offered few or none.
 */
export const GBP_PLACE_ACTION_TYPES = [
  "APPOINTMENT",
  "ONLINE_APPOINTMENT",
  "DINING_RESERVATION",
  "FOOD_ORDERING",
  "FOOD_DELIVERY",
  "FOOD_TAKEOUT",
  "SHOP_ONLINE",
] as const;

/** One of the seven link types. */
export type GbpPlaceActionType = (typeof GBP_PLACE_ACTION_TYPES)[number];

/** A link type Google offers one listing, with Google's own display name for it. */
export type GbpPlaceActionTypeOption = {
  placeActionType: GbpPlaceActionType;
  displayName: string;
};

/** One booking or ordering link on a listing. */
export type GbpPlaceActionLink = {
  /** Resource name, `locations/{id}/placeActionLinks/{id}`. */
  name: string;
  placeActionType: GbpPlaceActionType;
  uri: string;
  isPreferred: boolean;
  /** Whether this client may edit it; links from a partner (for example Reserve with Google) are not ours. */
  isEditable: boolean;
  /** "MERCHANT" for a link the business or its agency added, "AGGREGATOR_3P" for a partner's. */
  providerType: string | null;
};

/** What the owner approved to add. */
export type GbpPlaceActionLinkCreate = {
  placeActionType: GbpPlaceActionType;
  uri: string;
  isPreferred: boolean;
};

/** The kinds of value a Google attribute takes. */
export type GbpAttributeValueType = "BOOL" | "ENUM" | "REPEATED_ENUM" | "URL";

/** Google attribute ids look like `attributes/pay_mobile_nfc`. */
export const GBP_ATTRIBUTE_ID_PATTERN = /^attributes\/[a-z0-9_]{1,120}$/;

/** Most attribute changes one update may carry (a guard, not a documented Google limit). */
export const GBP_MAX_ATTRIBUTE_CHANGES = 100;

/**
 * One attribute the listing's category allows (`attributes.list`): what it is
 * called, how it is grouped, what kind of value it takes and, for choices, which
 * options exist. Only attributes in this list may be set (Google: availability
 * varies by category and country, so never offer one that is not listed).
 */
export type GbpAttributeMeta = {
  id: string;
  valueType: GbpAttributeValueType;
  displayName: string;
  groupDisplayName: string | null;
  /** The attribute takes several choices (`REPEATED_ENUM`). */
  repeatable: boolean;
  /** Google still lists it, but a change is ignored. Never offered for editing. */
  deprecated: boolean;
  /** The choices of an `ENUM` or `REPEATED_ENUM`, in Google's own order. */
  options: readonly { value: string; displayName: string }[];
};

/** An attribute value as set on a listing. */
export type GbpAttributeValue = {
  id: string;
  valueType: GbpAttributeValueType;
  /** `BOOL`: yes or no; null for the other kinds. */
  bool: boolean | null;
  /** `ENUM`: the chosen option; `REPEATED_ENUM`: the chosen options. */
  choices: readonly string[];
  /**
   * `REPEATED_ENUM` only: choices the owner explicitly said "no" to (Google's
   * `unsetValues`). Kept so a masked write that replaces the attribute does not
   * turn an explicit "no" into "unknown".
   */
  unsetChoices: readonly string[];
  /** `URL`: the links. */
  uris: readonly string[];
};

/**
 * A change to a listing's attributes. Google updates only the attributes named
 * in the update mask, so this touches nothing else: `set` writes these values,
 * `unset` removes these attributes.
 */
export type GbpAttributePatch = {
  set: readonly GbpAttributeValue[];
  unset: readonly string[];
};

/** Verification as reported by the provider. `unknown` means it was not reported. */
export type GbpVerification = "verified" | "unverified" | "unknown";

/**
 * Why a listing is or is not "in good standing" on Google (the Verifications API's Voice of
 * Merchant state). "Not verified" is not one thing, and each state needs different advice:
 * - `verified`: in good standing.
 * - `needs_verification`: no verification has been started; the owner starts one.
 * - `verification_pending`: one was started (a code or postcard is on its way); enter the code.
 * - `under_review`: Google is reviewing the listing; nothing to do but wait.
 * - `duplicate`: it duplicates another listing in good standing; ownership must be resolved.
 * - `suspended` / `disabled`: it breaks Google's guidelines; only Google Support can help.
 * - `unknown`: the backend does not report it, or the call failed.
 */
export type GbpVerificationStateKind =
  | "verified"
  | "needs_verification"
  | "verification_pending"
  | "under_review"
  | "duplicate"
  | "suspended"
  | "disabled"
  | "unknown";

/** The precise standing of one listing, read live from Google. */
export type GbpVerificationState = {
  kind: GbpVerificationStateKind;
  /** The location owns the business on Google (edits stay unpublished until it has voice of merchant). */
  hasBusinessAuthority: boolean | null;
};

/** Postal address in the shape FoundNearBy needs; lines are already trimmed. */
export type GbpAddress = {
  lines: readonly string[];
  locality: string | null;
  region: string | null;
  postalCode: string | null;
};

/** Weekday names as Google Business Information uses them. */
export type GbpWeekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

/** Clock time on a day (24h). */
export type GbpTimeOfDay = {
  hours: number;
  minutes: number;
};

/** One open period on the listing (may span midnight via different closeDay). */
export type GbpHoursPeriod = {
  openDay: GbpWeekday;
  closeDay: GbpWeekday;
  openTime: GbpTimeOfDay;
  closeTime: GbpTimeOfDay;
};

/** Regular weekly hours as FoundNearBy stores and patches them. */
export type GbpRegularHours = {
  periods: readonly GbpHoursPeriod[];
};

/** One Google business category. `id` is Google's name, e.g. `categories/gcid:pharmacy`. */
export type GbpCategory = {
  id: string;
  displayName: string;
};

/** A listing's categories: one primary plus up to nine additional. */
export type GbpCategorySet = {
  primary: GbpCategory | null;
  additional: readonly GbpCategory[];
};

/** Google category ids look like `categories/gcid:hair_salon`. */
export const GBP_CATEGORY_ID_PATTERN = /^categories\/[A-Za-z0-9_.:-]{1,120}$/;

/** Text a category search may contain: letters, digits, spaces, & \' and -, 2 to 60 characters. */
export const GBP_CATEGORY_QUERY_PATTERN = /^[\p{L}\p{N} &'-]{2,60}$/u;

/** Category search locale. India first, like the rest of the product. */
export const GBP_DEFAULT_CATEGORY_LOCALE = { regionCode: "IN", languageCode: "en" } as const;

/** Name and description limits for a service FoundNearBy adds (Google's documented recommendations). */
export const GBP_SERVICE_NAME_MAX = 140;
/** Longest description FoundNearBy sends for one service. */
export const GBP_SERVICE_DESCRIPTION_MAX = 250;
/** Most services one write may add (one approval = one write). */
export const GBP_MAX_NEW_SERVICES_PER_WRITE = 30;
/** Largest service list FoundNearBy will write back; a guard, not a documented Google limit. */
export const GBP_MAX_SERVICE_ITEMS = 200;

/** A free-form service FoundNearBy asks to add to a listing. */
export type GbpNewService = {
  name: string;
  description?: string;
};

/** Google allows at most nine additional categories. */
export const GBP_MAX_ADDITIONAL_CATEGORIES = 9;

/** One business location the owner can manage, in provider-neutral form. */
export type GbpLocation = {
  /** Business Information v1 resource name, e.g. `locations/123`. */
  resourceName: string;
  /** Owning account resource name, e.g. `accounts/456`. */
  accountName: string;
  title: string;
  primaryCategory: string | null;
  /** Primary and additional categories with Google's ids. */
  categories: GbpCategorySet;
  address: GbpAddress | null;
  primaryPhone: string | null;
  websiteUri: string | null;
  description: string | null;
  /** Weekly hours when the backend returned them; null if omitted. */
  regularHours: GbpRegularHours | null;
  /** Place names the business serves when it travels to customers. */
  serviceAreaPlaces: readonly string[];
  /**
   * The services the listing shows on Google: the owner's free-form labels PLUS the services
   * Google users or other sources added that the owner has not reviewed yet (read with
   * `locations.getGoogleUpdated`, structured items resolved to their display names).
   */
  serviceNames: readonly string[];
  /**
   * Fields Google users or other sources changed that the owner has not reviewed (the
   * `diffMask` of `getGoogleUpdated`, for example `serviceItems`). Empty when none. While
   * `serviceItems` is here, a services write could replace those published services, so none
   * is proposed or sent.
   */
  unreviewedGoogleUpdates: readonly string[];
  /**
   * The services among those Google changes that the owner's own list does not have (display
   * names). Read-only information for the owner to review; absent or empty when none.
   */
  googleAddedServiceNames?: readonly string[];
  /** Display names of the services Google predefines for the primary category (avoid free-form duplicates). */
  predefinedServiceNames: readonly string[];
  /** Whether Google lets this listing edit its service list; null when it was not reported. */
  canModifyServices: boolean | null;
  verification: GbpVerification;
  /**
   * Google Places placeId when the backend returned it (write-a-review URL).
   * Null when omitted — never invent one.
   */
  placeId: string | null;
  /**
   * Where the listing is, when Google returned coordinates. Absent when it did not: never guessed. Read-only and not part of
   * what the profile change guard watches.
   */
  latlng?: { lat: number; lng: number };
  /** The listing's primary language, when Google returned it. Absent when not. */
  languageCode?: string;
  /** The country of the address as a region code ("IN", "US"), when Google returned it. Absent when not. */
  regionCode?: string;
};

/**
 * The profile fields FoundNearBy may change on a listing. Only fields present
 * are written; absent fields are left untouched. Phone is the primary phone.
 */
export type GbpLocationPatch = {
  description?: string;
  websiteUri?: string;
  primaryPhone?: string;
  regularHours?: GbpRegularHours;
  /**
   * The WHOLE category set to write. Google refuses to patch the primary or the
   * additional categories on their own, so a write always carries both.
   */
  categories?: { primaryId: string; additionalIds: readonly string[] };
  /**
   * Free-form services to ADD. Google only accepts the whole list, so the wire
   * client reads the current list, keeps every item exactly as Google returned
   * it, and appends these (skipping duplicates). It never removes anything.
   */
  addServices?: readonly GbpNewService[];
};

/** One daily metric FoundNearBy charts from the Performance API. */
export type GbpPerformanceMetricId =
  | "CALL_CLICKS"
  | "WEBSITE_CLICKS"
  | "BUSINESS_DIRECTION_REQUESTS"
  | "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"
  | "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH"
  | "BUSINESS_IMPRESSIONS_MOBILE_MAPS"
  | "BUSINESS_IMPRESSIONS_DESKTOP_MAPS";

/** Inclusive calendar date (UTC date parts as the Performance API expects). */
export type GbpCalendarDate = {
  year: number;
  month: number;
  day: number;
};

/** Bounded range for a performance pull (inclusive). */
export type GbpPerformanceRange = {
  startDate: GbpCalendarDate;
  endDate: GbpCalendarDate;
};

/** Aggregated totals for one metric over the requested range. */
export type GbpPerformanceMetricTotal = {
  metric: GbpPerformanceMetricId;
  /** Sum of daily values in range; 0 when the backend returned no points. */
  total: number;
};

/**
 * Provider-neutral performance snapshot. Totals only — product UI does not
 * need raw time series. Never treat sandbox totals as real Google evidence.
 */
export type GbpPerformanceSnapshot = {
  locationResourceName: string;
  range: GbpPerformanceRange;
  metrics: readonly GbpPerformanceMetricTotal[];
};

/** A calendar month (month is 1 to 12). */
export type GbpMonth = { year: number; month: number };

/** Inclusive range of months for a search-keywords pull. */
export type GbpMonthlyRange = { startMonth: GbpMonth; endMonth: GbpMonth };

/**
 * One phrase people searched to find the listing. Google reports either an exact count of unique users
 * (`count`) or, for small numbers, only a ceiling (`belowThreshold`: the real number is below it). Exactly
 * one of the two is set.
 */
export type GbpSearchKeyword = {
  /** Lower-cased phrase as the person typed it. */
  keyword: string;
  count: number | null;
  belowThreshold: number | null;
};

/** The search phrases for one location over a range of months, as read live from Google. */
export type GbpSearchKeywords = {
  locationResourceName: string;
  range: GbpMonthlyRange;
  keywords: readonly GbpSearchKeyword[];
};

/** Star rating as a number FoundNearBy can reason about (Google sends enums). */
export type GbpStarRating = 1 | 2 | 3 | 4 | 5;

/**
 * One customer review on a listing. Domain-only: wire enums and resource
 * names are mapped inside the adapter. `replyComment` is null when unanswered.
 */
export type GbpReview = {
  /** Full resource name, e.g. `accounts/1/locations/2/reviews/3`. */
  name: string;
  reviewId: string;
  starRating: GbpStarRating | null;
  comment: string | null;
  reviewerDisplayName: string | null;
  createTime: string | null;
  updateTime: string | null;
  replyComment: string | null;
  replyUpdateTime: string | null;
};

/** Topic types FoundNearBy can create as a Google local post. */
export type GbpLocalPostTopic = "STANDARD" | "EVENT" | "OFFER";

/**
 * The button a Google post can carry (`CallToAction.ActionType`). `CALL` takes no link (Google dials
 * the listing's number); every other button needs one. Google ignores the button on an OFFER post.
 */
export type GbpPostButtonType = "LEARN_MORE" | "BOOK" | "ORDER" | "SHOP" | "SIGN_UP" | "CALL";

/**
 * When an event or offer runs, as the owner typed it: calendar dates
 * (`YYYY-MM-DD`) and optional wall-clock times (`HH:mm`), no timezone, exactly
 * how Google stores them. Never invented by an agent.
 */
export type GbpPostEvent = {
  title: string;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
};

/** Owner-supplied offer details (an OFFER post also carries a `GbpPostEvent`). */
export type GbpPostOffer = {
  couponCode: string | null;
  /** The https link where the offer can be redeemed online. */
  redeemUrl: string | null;
  terms: string | null;
};

/** Owner-authored local post body (domain). */
export type GbpLocalPostCreate = {
  summary: string;
  topicType?: GbpLocalPostTopic;
  /** The button's link. With no `callToActionType` it is a Learn more button (older posts). Unused for CALL. */
  callToActionUrl?: string | null;
  /** Which button the post carries; null or absent with a link means Learn more. */
  callToActionType?: GbpPostButtonType | null;
  /**
   * Optional public https photo URL Google fetches and attaches to the post.
   * Only sent when `capabilities().postMedia` is supported.
   */
  imageUrl?: string | null;
  /** Required for EVENT and OFFER; must be absent for STANDARD. */
  event?: GbpPostEvent | null;
  /** Only for OFFER. */
  offer?: GbpPostOffer | null;
};

/**
 * One Google local post as FoundNearBy stores it after create/read-back.
 * Name is the full resource (accounts/.../locations/.../localPosts/...).
 */
export type GbpLocalPost = {
  name: string;
  summary: string | null;
  topicType: GbpLocalPostTopic | string;
  callToActionUrl: string | null;
  /** The button as read back (Google's action type), or null/absent when the post has none. */
  callToActionType?: string | null;
  /**
   * Photo attached to the post as read back (source URL when the backend keeps
   * it, else Google's own URL). Null means no photo is attached.
   */
  imageUrl: string | null;
  /** Event/offer schedule as read back; null for plain updates. */
  event: GbpPostEvent | null;
  offer: GbpPostOffer | null;
  createTime: string | null;
  updateTime: string | null;
  state: string | null;
};

/** Media kinds FoundNearBy can create (v1: PHOTO only; video later). */
export type GbpMediaFormat = "PHOTO";

/**
 * Create a media item either from a publicly reachable source URL, or from the photo's own bytes,
 * which the real Google client uploads directly (start an upload, send the bytes, create from the
 * returned reference). The local and sandbox backends take URLs only and refuse bytes.
 */
export type GbpMediaCreate = {
  mediaFormat: GbpMediaFormat;
  description?: string | null;
  /** Where the photo belongs on the listing. Defaults to `ADDITIONAL` (Google's general bucket). */
  category?: GbpMediaCategory;
} & (
  | { sourceUrl: string; bytes?: undefined; contentType?: undefined }
  | { sourceUrl?: undefined; bytes: Uint8Array; contentType: "image/jpeg" | "image/png" }
);

/**
 * Photo categories (Google's `locationAssociation.category`) a general business can
 * upload to. `LOGO` is deprecated (Google maps it to `PROFILE`), so it is never sent;
 * `ROOMS`, `MENU` and `FOOD_AND_DRINK` suit only some business types and are left out.
 */
export const GBP_MEDIA_UPLOAD_CATEGORIES = [
  "COVER",
  "PROFILE",
  "EXTERIOR",
  "INTERIOR",
  "PRODUCT",
  "AT_WORK",
  "COMMON_AREA",
  "TEAMS",
  "ADDITIONAL",
] as const;
export type GbpMediaCategory = (typeof GBP_MEDIA_UPLOAD_CATEGORIES)[number];

/** A listing has only ONE cover photo and ONE profile photo (per Google's reference). */
export const GBP_SINGLE_PHOTO_CATEGORIES: readonly GbpMediaCategory[] = ["COVER", "PROFILE"];

/** The photos we read for a listing, with Google's own total (the list is bounded). */
export type GbpMediaList = {
  items: readonly GbpMediaItem[];
  /** Google's `totalMediaItemCount` (null when the backend does not say), which can exceed `items`. */
  total: number | null;
};

/**
 * One listing media item after create/list. Never invent googleUrl for mocks —
 * mocks may set googleUrl to the source URL with isSandbox evidence elsewhere.
 */
export type GbpMediaItem = {
  name: string;
  mediaFormat: GbpMediaFormat | string;
  sourceUrl: string | null;
  googleUrl: string | null;
  thumbnailUrl: string | null;
  description: string | null;
  createTime: string | null;
  /** Google's `locationAssociation.category` as returned (a raw string: new values may appear); null when absent. */
  category: string | null;
  /** True when Google attributes the photo to someone (for example a customer); we store no names. */
  hasAttribution: boolean;
};

/** Identifies whose Google data to read. Providers resolve credentials from it. */
export type GbpOwnerContext = {
  organizationId: string;
};

/**
 * How an owner starts connecting. `ready` means credentials already exist (a
 * server-side sandbox token, or a grant the owner gave earlier); `redirect`
 * means the owner must complete a consent screen first. `pending` is an opaque,
 * encrypted blob the caller keeps in an httpOnly cookie and hands back,
 * untouched, to `completeConnect` when the consent screen returns.
 */
export type GbpConnectStart =
  | { kind: "ready" }
  | { kind: "redirect"; url: string; pending: string };

/**
 * Whether this workspace holds an owner-given grant. `managed` means the
 * provider needs none (a server-wide credential or offline data), so there is
 * nothing for an owner to connect or disconnect.
 */
export type GbpGrantStatus = "connected" | "not_connected" | "managed";

/** What the consent screen sent back to our callback, plus the cookie from `beginConnect`. */
export type GbpCallbackInput = {
  /** Query string of the callback request (`code`, `state`, or `error`). */
  params: URLSearchParams;
  /** The `pending` value `beginConnect` returned; undefined if the cookie is gone. */
  pending: string | undefined;
};
