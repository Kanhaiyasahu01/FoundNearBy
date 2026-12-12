import "server-only";

import type { z } from "zod";
import {
  GbpApiError,
  GbpAuthError,
  GbpError,
  GbpUnsupportedError,
} from "@/server/channels/gbp/errors";
import {
  GBP_CATEGORY_ID_PATTERN,
  GBP_CATEGORY_QUERY_PATTERN,
  GBP_MAX_ADDITIONAL_CATEGORIES,
  GBP_MAX_NEW_SERVICES_PER_WRITE,
  GBP_MAX_SERVICE_ITEMS,
  GBP_SERVICE_DESCRIPTION_MAX,
  GBP_SERVICE_NAME_MAX,
  type GbpAttributeMeta,
  type GbpAttributePatch,
  type GbpAttributeValue,
  type GbpCategory,
  type GbpNewService,
  type GbpLocalPost,
  type GbpLocalPostCreate,
  type GbpLocation,
  type GbpLocationPatch,
  type GbpMediaCreate,
  type GbpMediaItem,
  type GbpMediaList,
  type GbpMonthlyRange,
  type GbpPerformanceMetricId,
  type GbpPerformanceRange,
  type GbpPerformanceSnapshot,
  type GbpPlaceActionLink,
  type GbpPlaceActionLinkCreate,
  type GbpPlaceActionTypeOption,
  type GbpReview,
  type GbpSearchKeyword,
  type GbpSearchKeywords,
  type GbpVerificationState,
} from "@/server/channels/gbp/types";
import {
  attributeMetadataPageSchema,
  attributesAckSchema,
  attributesReadSchema,
  buildAttributesUpdate,
  toGbpAttributeMetas,
  toGbpAttributeValues,
} from "@/server/channels/gbp/wire/attributes";
import {
  toGbpLocalPost,
  toGbpLocation,
  toGbpMediaItem,
  toGbpPerformanceSnapshot,
  toGbpReview,
  toPlaceActionLink,
  toPlaceActionType,
  toVerificationState,
  toWireEvent,
  toWireOffer,
  type GoogleUpdatedInput,
} from "@/server/channels/gbp/wire/map";
import {
  accountsPageSchema,
  categoriesPageSchema,
  deleteReviewReplyAckSchema,
  googleUpdatedSchema,
  localPostsPageSchema,
  locationAckSchema,
  locationsPageSchema,
  mediaDataRefSchema,
  mediaPageSchema,
  performanceMultiSeriesSchema,
  placeActionLinksPageSchema,
  placeActionTypesPageSchema,
  wirePlaceActionLinkSchema,
  phoneNumbersReadSchema,
  reviewReplyAckSchema,
  serviceItemsReadSchema,
  reviewsPageSchema,
  searchKeywordsPageSchema,
  rpcErrorSchema,
  voiceOfMerchantStateSchema,
  wireLocalPostSchema,
  wireMediaItemSchema,
} from "@/server/channels/gbp/wire/schemas";

/** Fields FoundNearBy reads when importing a profile. `readMask` is mandatory in v1. */
const LOCATION_READ_MASK =
  "name,title,storefrontAddress,phoneNumbers,websiteUri,categories,profile,regularHours,serviceArea,serviceItems,metadata,latlng,languageCode";

/** Metrics pulled on every performance snapshot (bounded, owner-useful set). */
export const DEFAULT_PERFORMANCE_METRICS = [
  "CALL_CLICKS",
  "WEBSITE_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
] as const satisfies readonly GbpPerformanceMetricId[];

const REQUEST_TIMEOUT_MS = 8_000;
/** Creating a post or photo: Google may fetch the photo URL before answering. */
const CREATE_TIMEOUT_MS = 20_000;
/** Sending a photo's bytes can take longer than a JSON call on a slow connection. */
const UPLOAD_TIMEOUT_MS = 60_000;
const MAX_RETRIES = 2;
/** Owners rarely manage more than a handful of accounts; bound the fan-out. */
const MAX_ACCOUNTS = 5;
const LOCATIONS_PAGE_SIZE = 100;
const MAX_LOCATION_PAGES = 3;
const REVIEWS_PAGE_SIZE = 50;
const MAX_REVIEW_PAGES = 5;

export type GbpRestClientConfig = {
  /** Account Management v1 root (Google host, or the sandbox host). */
  accountManagementRoot: string;
  /** Business Information v1 root (Google host, or the sandbox host). */
  businessInformationRoot: string;
  /**
   * My Business v4 root for reviews (and future posts). Google uses a separate
   * host; the sandbox serves v4 on the same API origin.
   */
  myBusinessRoot: string;
  /**
   * Business Profile Performance v1 root. Google uses a separate host; the
   * sandbox serves performance on the same API origin.
   */
  performanceRoot: string;
  /**
   * Business Profile Verifications v1 root (Voice of Merchant state). Google serves it from its
   * own host; a backend without it leaves this out and `getVerificationState` refuses.
   */
  verificationsRoot?: string;
  /**
   * Place Actions v1 root (booking and ordering links). Google serves it from its own host; a backend
   * without it leaves this out and the place-action calls refuse.
   */
  placeActionsRoot?: string;
  /**
   * Returns the bearer token for the host these roots point at. Called per
   * request and never stored, so a sandbox token can only ever reach the
   * sandbox and a Google token only Google.
   */
  getBearerToken: () => Promise<string>;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  /** Base backoff in ms (doubles per retry). Tests set 0. */
  retryDelayMs?: number;
};

/** GBP REST client over the Google wire format. */
export type GbpRestClient = {
  listLocations: () => Promise<GbpLocation[]>;
  /**
   * The precise standing of one listing on Google (needs verification, code pending, under
   * review, duplicate, suspended, or verified). Read-only; starts nothing.
   */
  getVerificationState: (locationResourceName: string) => Promise<GbpVerificationState>;
  /** The booking and ordering link types Google offers this location (an empty list when none). */
  listPlaceActionTypes: (locationResourceName: string) => Promise<GbpPlaceActionTypeOption[]>;
  /** The location's booking and ordering links, ours and partners'. */
  listPlaceActionLinks: (locationResourceName: string) => Promise<GbpPlaceActionLink[]>;
  /** Add one link. Not retried on a server error: the caller lists links first and last to stay safe. */
  createPlaceActionLink: (
    locationResourceName: string,
    link: GbpPlaceActionLinkCreate
  ) => Promise<GbpPlaceActionLink>;
  /** PATCH profile fields. Throws on any non-2xx; never reports verification. */
  updateLocation: (
    resourceName: string,
    patch: GbpLocationPatch
  ) => Promise<void>;
  /** Search Google's category list by name (one bounded page, newest-relevant first). */
  searchCategories: (
    query: string,
    options: { regionCode: string; languageCode: string }
  ) => Promise<GbpCategory[]>;
  /** List reviews for one location resource (`locations/{id}`). */
  listReviews: (locationResourceName: string) => Promise<GbpReview[]>;
  /** PUT reply comment on one review resource name. */
  replyToReview: (reviewName: string, comment: string) => Promise<void>;
  /** DELETE the reply on one review resource name. */
  deleteReviewReply: (reviewName: string) => Promise<void>;
  /** Aggregated Performance API totals for one location and date range. */
  getPerformance: (
    locationResourceName: string,
    range: GbpPerformanceRange,
    metrics?: readonly GbpPerformanceMetricId[]
  ) => Promise<GbpPerformanceSnapshot>;
  /** The phrases people searched to find one location, by month range (live read, nothing stored). */
  getSearchKeywords: (
    locationResourceName: string,
    range: GbpMonthlyRange
  ) => Promise<GbpSearchKeywords>;
  createLocalPost: (
    locationResourceName: string,
    post: GbpLocalPostCreate
  ) => Promise<GbpLocalPost>;
  getLocalPost: (postName: string) => Promise<GbpLocalPost | null>;
  listLocalPosts: (locationResourceName: string) => Promise<GbpLocalPost[]>;
  createMedia: (
    locationResourceName: string,
    media: GbpMediaCreate
  ) => Promise<GbpMediaItem>;
  getMedia: (mediaName: string) => Promise<GbpMediaItem | null>;
  listMedia: (locationResourceName: string) => Promise<GbpMediaList>;
  deleteMedia: (mediaName: string) => Promise<void>;
  /** The attributes currently set on a location (`locations/{id}/attributes`). */
  getAttributes: (locationResourceName: string) => Promise<GbpAttributeValue[]>;
  /** The attributes the location's category allows (`attributes.list` by location). */
  listAttributeMetadata: (locationResourceName: string) => Promise<GbpAttributeMeta[]>;
  /** Update only the attributes in the patch (Google's `attributeMask`); nothing else is touched. */
  updateAttributes: (
    locationResourceName: string,
    patch: GbpAttributePatch
  ) => Promise<void>;
};

const CATEGORY_ID = GBP_CATEGORY_ID_PATTERN;
const CATEGORY_SEARCH_PAGE_SIZE = 20;
const CATEGORY_QUERY = GBP_CATEGORY_QUERY_PATTERN;
const REGION_CODE = /^[A-Z]{2}$/;
const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

/** `locations/{id}` tail of a stored resource name (Business Information v1 takes no account prefix). */
const LOCATION_TAIL = /(locations\/[\w-]+)$/;
const REVIEW_NAME = /^accounts\/[\w-]+\/locations\/[\w-]+\/reviews\/[\w-]+$/;
const LOCAL_POST_NAME =
  /^accounts\/[\w-]+\/locations\/[\w-]+\/localPosts\/[\w-]+$/;
const ATTRIBUTE_PAGE_SIZE = 200;
const MAX_ATTRIBUTE_PAGES = 3;
const MEDIA_NAME =
  /^accounts\/[\w-]+\/locations\/[\w-]+\/media\/[\w-]+$/;
const POSTS_PAGE_SIZE = 20;
const MAX_POST_PAGES = 3;
/** Google's documented default page size for media; three pages bound one read at 300 photos. */
const MEDIA_PAGE_SIZE = 100;
const MAX_MEDIA_PAGES = 3;

/**
 * Translate our domain patch to Google's `updateMask` + body. Pure so the exact
 * wire shape is unit-tested; throws if the patch changes nothing.
 *
 * Google refuses to update the primary phone alone ("primary or additional phone
 * numbers cannot be updated independently", seen on real Google 2026-11-19), so
 * a phone change masks `phoneNumbers` and must re-send the CURRENT additional
 * numbers, otherwise they would be wiped.
 */
export function buildLocationPatch(
  patch: GbpLocationPatch,
  additionalPhones: readonly string[] = [],
  /** The WHOLE service list to write, from `buildServiceItems`; omitted when nothing is added. */
  serviceItems?: readonly Record<string, unknown>[]
): {
  updateMask: string;
  body: Record<string, unknown>;
} {
  const mask: string[] = [];
  const body: Record<string, unknown> = {};
  if (patch.description !== undefined) {
    mask.push("profile.description");
    body.profile = { description: patch.description };
  }
  if (patch.websiteUri !== undefined) {
    mask.push("websiteUri");
    body.websiteUri = patch.websiteUri;
  }
  if (patch.primaryPhone !== undefined) {
    mask.push("phoneNumbers");
    body.phoneNumbers = {
      primaryPhone: patch.primaryPhone,
      ...(additionalPhones.length > 0
        ? { additionalPhones: [...additionalPhones] }
        : {}),
    };
  }
  if (serviceItems !== undefined) {
    mask.push("serviceItems");
    body.serviceItems = [...serviceItems];
  }
  if (patch.categories !== undefined) {
    // Whole block, always: Google answers 400 "primary or additional categories
    // cannot be updated independently" to either half alone (live check 2026-11-19).
    const { primaryId, additionalIds } = patch.categories;
    const ids = [primaryId, ...additionalIds];
    if (!ids.every((id) => CATEGORY_ID.test(id))) {
      throw new GbpApiError("Invalid category", null);
    }
    const extras = [...new Set(additionalIds)].filter((id) => id !== primaryId);
    if (extras.length > GBP_MAX_ADDITIONAL_CATEGORIES) {
      throw new GbpApiError("Too many additional categories", null);
    }
    mask.push("categories");
    body.categories = {
      primaryCategory: { name: primaryId },
      additionalCategories: extras.map((name) => ({ name })),
    };
  }
  if (patch.regularHours !== undefined) {
    mask.push("regularHours");
    body.regularHours = {
      periods: patch.regularHours.periods.map((period) => ({
        openDay: period.openDay,
        closeDay: period.closeDay,
        openTime: {
          hours: period.openTime.hours,
          minutes: period.openTime.minutes,
        },
        closeTime: {
          hours: period.closeTime.hours,
          minutes: period.closeTime.minutes,
        },
      })),
    };
  }
  if (mask.length === 0) {
    throw new GbpApiError("Nothing to update", null);
  }
  return { updateMask: mask.join(","), body };
}

/** The label of a free-form item as Google sent it, lower-cased for comparison. */
function freeFormLabel(item: Record<string, unknown>): string | null {
  const free = item.freeFormServiceItem as
    | { label?: { displayName?: unknown } }
    | undefined;
  const name = free?.label?.displayName;
  return typeof name === "string" ? name.trim().toLowerCase() : null;
}

/**
 * Build the WHOLE service list to write: every item Google returned, untouched
 * and in order (structured items, prices, languages, anything Google adds later
 * stays exactly as it was), then the new free-form items. Google only accepts
 * the full list, so rebuilding it from a narrower domain model would silently
 * drop what FoundNearBy does not model.
 *
 * New names that are already on the listing (free-form label, ignoring case) or
 * are one of the category's predefined services are skipped, not duplicated.
 * Returns `added: 0` when there is nothing to send.
 */
export function buildServiceItems(
  existing: readonly Record<string, unknown>[],
  primaryCategoryId: string,
  additions: readonly GbpNewService[],
  predefinedNames: readonly string[] = []
): { items: Record<string, unknown>[]; added: number } {
  if (!CATEGORY_ID.test(primaryCategoryId)) {
    throw new GbpApiError("The Google profile has no usable main category for services", null);
  }
  if (additions.length > GBP_MAX_NEW_SERVICES_PER_WRITE) {
    throw new GbpApiError("Too many services in one change", null);
  }
  const taken = new Set<string>(
    [
      ...existing.map(freeFormLabel),
      ...predefinedNames.map((name) => name.trim().toLowerCase()),
    ].filter((name): name is string => Boolean(name))
  );

  const items: Record<string, unknown>[] = [...existing];
  let added = 0;
  for (const service of additions) {
    const name = service.name.trim().replace(/\s+/g, " ");
    const description = service.description?.trim();
    if (!name || name.length > GBP_SERVICE_NAME_MAX) {
      throw new GbpApiError("A service name is empty or too long", null);
    }
    if (description && description.length > GBP_SERVICE_DESCRIPTION_MAX) {
      throw new GbpApiError("A service description is too long", null);
    }
    const key = name.toLowerCase();
    if (taken.has(key)) continue;
    taken.add(key);
    items.push({
      freeFormServiceItem: {
        category: primaryCategoryId,
        label: { displayName: name, ...(description ? { description } : {}) },
      },
    });
    added += 1;
  }
  if (items.length > GBP_MAX_SERVICE_ITEMS) {
    throw new GbpApiError("This Google profile already has too many services", null);
  }
  return { items, added };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Build a Google-shaped GBP REST client. Sandbox and real Google share this
 * format; each provider supplies hosts and credential. Responses are
 * schema-validated; GETs/PATCHs/PUTs retry on 429/5xx with backoff.
 */
export function createGbpRestClient(config: GbpRestClientConfig): GbpRestClient {
  const doFetch = config.fetchImpl ?? fetch;
  const baseDelay = config.retryDelayMs ?? 300;

  /**
   * One JSON call with timeout and retry on 429/5xx. Retrying GET/PATCH/PUT/DELETE
   * is safe: they set or read fixed values, so a repeat cannot duplicate anything.
   *
   * POST creates a new resource (post, photo). A timeout or 5xx can mean Google
   * already accepted it, so retrying could publish twice on real Google. POST is
   * therefore retried only on 429 (Google rejected it before doing anything), and
   * gets a longer timeout because Google fetches the photo URL during the call.
   */
  async function requestJson<T>(
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
    url: URL,
    schema: z.ZodType<T>,
    jsonBody?: Record<string, unknown>
  ): Promise<T> {
    const creates = method === "POST";
    const timeoutMs = creates ? CREATE_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
    for (let attempt = 0; ; attempt += 1) {
      const withinRetries = attempt < MAX_RETRIES;
      const canRetry = withinRetries && !creates;
      let response: Response;
      try {
        response = await doFetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${await config.getBearerToken()}`,
            Accept: "application/json",
            ...(jsonBody ? { "Content-Type": "application/json" } : {}),
          },
          body: jsonBody ? JSON.stringify(jsonBody) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
        });
      } catch (error) {
        // Credential/config failures from `getBearerToken` are not transient.
        if (error instanceof GbpError) throw error;
        if (canRetry) {
          await sleep(baseDelay * 2 ** attempt);
          continue;
        }
        throw new GbpApiError(
          creates
            ? "Google Business Profile did not answer; the item may or may not have been created"
            : "Could not reach Google Business Profile",
          null
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new GbpAuthError(
          "Google Business Profile access was denied or expired"
        );
      }

      if (response.status === 429 || response.status >= 500) {
        // 429 is safe to retry even for POST; 5xx is not (see above).
        if (response.status === 429 ? withinRetries : canRetry) {
          await sleep(baseDelay * 2 ** attempt);
          continue;
        }
        throw new GbpApiError(
          "Google Business Profile is busy or unavailable",
          response.status
        );
      }

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          rpcErrorSchema.safeParse(body).data?.error?.message?.slice(0, 200) ??
          "Google Business Profile request failed";
        throw new GbpApiError(message, response.status);
      }

      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        throw new GbpApiError(
          "Google Business Profile returned an unexpected response",
          response.status
        );
      }
      return parsed.data;
    }
  }

  function getJson<T>(url: URL, schema: z.ZodType<T>): Promise<T> {
    return requestJson("GET", url, schema);
  }

  /**
   * Send a photo's bytes into an upload reference Google issued (`media:startUpload`). Not retried:
   * the apply job retries the whole create, which starts a fresh upload.
   */
  async function uploadBytes(url: URL, bytes: Uint8Array, contentType: string): Promise<void> {
    // The parameter name exactly as Google's "Upload media" page writes it.
    url.searchParams.set("upload_type", "media");
    let response: Response;
    try {
      response = await doFetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${await config.getBearerToken()}`, "Content-Type": contentType },
        body: Buffer.from(bytes),
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      if (error instanceof GbpError) throw error;
      throw new GbpApiError("Could not send the photo to Google Business Profile", null);
    }
    if (response.status === 401 || response.status === 403) {
      throw new GbpAuthError("Google Business Profile access was denied or expired");
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const message = rpcErrorSchema.safeParse(body).data?.error?.message?.slice(0, 200) ?? "Google Business Profile did not accept the photo";
      throw new GbpApiError(message, response.status);
    }
  }

  async function listAccountNames(): Promise<string[]> {
    const url = new URL("/v1/accounts", config.accountManagementRoot);
    const page = await getJson(url, accountsPageSchema);
    return (page.accounts ?? []).slice(0, MAX_ACCOUNTS).map((a) => a.name);
  }

  /**
   * `locations.getGoogleUpdated`: the fields Google users or other sources changed that the
   * owner has not reviewed, with their published service items. Read-only.
   */
  async function readGoogleUpdated(locationName: string): Promise<GoogleUpdatedInput> {
    const tail = LOCATION_TAIL.exec(locationName)?.[1];
    if (!tail) throw new GbpApiError("Invalid location name", null);
    const url = new URL(`/v1/${tail}:getGoogleUpdated`, config.businessInformationRoot);
    url.searchParams.set("readMask", "serviceItems");
    const updated = await getJson(url, googleUpdatedSchema);
    return {
      fields: (updated.diffMask ?? "")
        .split(",")
        .map((field) => field.trim())
        .filter(Boolean),
      serviceItems: updated.location?.serviceItems,
    };
  }

  async function listAccountLocations(
    accountName: string
  ): Promise<GbpLocation[]> {
    const locations: GbpLocation[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < MAX_LOCATION_PAGES; page += 1) {
      const url = new URL(
        `/v1/${accountName}/locations`,
        config.businessInformationRoot
      );
      url.searchParams.set("readMask", LOCATION_READ_MASK);
      url.searchParams.set("pageSize", String(LOCATIONS_PAGE_SIZE));
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const result = await getJson(url, locationsPageSchema);
      for (const wire of result.locations ?? []) {
        // Only when Google says something changed that the owner has not reviewed: one extra
        // read per such listing. A failure leaves the listing as the owner's own list shows it.
        const updated = wire.metadata?.hasGoogleUpdated
          ? await readGoogleUpdated(wire.name).catch(() => null)
          : null;
        locations.push(toGbpLocation(accountName, wire, updated));
      }
      pageToken = result.nextPageToken;
      if (!pageToken) break;
    }
    return locations;
  }

  async function resolveLocationParent(
    locationResourceName: string
  ): Promise<string> {
    const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
    if (!tail) throw new GbpApiError("Invalid location name", null);

    const alreadyParent =
      /^accounts\/[\w-]+\/locations\/[\w-]+$/.exec(locationResourceName);
    if (alreadyParent) return locationResourceName;

    const locations = await listAccountNames().then((names) =>
      Promise.all(names.map((name) => listAccountLocations(name)))
    );
    const match = locations.flat().find((loc) => {
      const locTail = LOCATION_TAIL.exec(loc.resourceName)?.[1];
      return locTail === tail || loc.resourceName === locationResourceName;
    });
    if (!match) {
      throw new GbpApiError("Location was not found on this Google account", null);
    }
    return `${match.accountName}/${tail}`;
  }

  return {
    async listLocations() {
      const accountNames = await listAccountNames();
      // One independent read per account (bounded by MAX_ACCOUNTS), in parallel.
      const perAccount = await Promise.all(
        accountNames.map((name) => listAccountLocations(name))
      );
      return perAccount.flat();
    },
    async getVerificationState(locationResourceName) {
      if (!config.verificationsRoot) {
        throw new GbpUnsupportedError("This Google backend has no verification state");
      }
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const url = new URL(`/v1/${tail}/VoiceOfMerchantState`, config.verificationsRoot);
      return toVerificationState(await getJson(url, voiceOfMerchantStateSchema));
    },
    async listPlaceActionTypes(locationResourceName) {
      if (!config.placeActionsRoot) {
        throw new GbpUnsupportedError("This Google backend has no place actions");
      }
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const options: GbpPlaceActionTypeOption[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 3; page += 1) {
        const url = new URL("/v1/placeActionTypeMetadata", config.placeActionsRoot);
        // Which types apply is decided per location, so ask with the location filter (not a region).
        url.searchParams.set("filter", `location=${tail}`);
        url.searchParams.set("languageCode", "en");
        url.searchParams.set("pageSize", "50");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, placeActionTypesPageSchema);
        for (const wire of result.placeActionTypeMetadata ?? []) {
          const type = toPlaceActionType(wire.placeActionType);
          if (type) options.push({ placeActionType: type, displayName: wire.displayName?.trim() || type });
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return options;
    },
    async listPlaceActionLinks(locationResourceName) {
      if (!config.placeActionsRoot) {
        throw new GbpUnsupportedError("This Google backend has no place actions");
      }
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const links: GbpPlaceActionLink[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 5; page += 1) {
        const url = new URL(`/v1/${tail}/placeActionLinks`, config.placeActionsRoot);
        url.searchParams.set("pageSize", "50");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, placeActionLinksPageSchema);
        for (const wire of result.placeActionLinks ?? []) {
          const link = toPlaceActionLink(wire);
          if (link) links.push(link);
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return links;
    },
    async createPlaceActionLink(locationResourceName, link) {
      if (!config.placeActionsRoot) {
        throw new GbpUnsupportedError("This Google backend has no place actions");
      }
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const uri = link.uri.trim();
      if (!/^https:\/\/\S+$/i.test(uri) || uri.length > 2048) {
        throw new GbpApiError("A booking or ordering link must be a public https address", null);
      }
      const url = new URL(`/v1/${tail}/placeActionLinks`, config.placeActionsRoot);
      const wire = await requestJson("POST", url, wirePlaceActionLinkSchema, {
        uri,
        placeActionType: link.placeActionType,
        isPreferred: link.isPreferred,
      });
      const created = toPlaceActionLink(wire);
      if (!created) throw new GbpApiError("Google returned a link type we do not know", null);
      return created;
    },
    async updateLocation(resourceName, patch) {
      const tail = LOCATION_TAIL.exec(resourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      // A phone change must carry the existing additional numbers (see buildLocationPatch).
      let additionalPhones: readonly string[] = [];
      if (patch.primaryPhone !== undefined) {
        const read = new URL(`/v1/${tail}`, config.businessInformationRoot);
        read.searchParams.set("readMask", "phoneNumbers");
        const current = await getJson(read, phoneNumbersReadSchema);
        additionalPhones = current.phoneNumbers?.additionalPhones ?? [];
      }
      // Adding services is read-modify-write: Google takes the whole list (see buildServiceItems).
      let serviceItems: Record<string, unknown>[] | undefined;
      if (patch.addServices && patch.addServices.length > 0) {
        // Google's own published services (added by users or other sources, not yet reviewed
        // by the owner) are NOT in the owner's list. Writing the whole list could replace them,
        // so nothing is written while any are waiting for review.
        // A failed check fails closed too (only "endpoint not found" means nothing is waiting),
        // so a Google hiccup can never turn into an overwrite.
        const waiting = await readGoogleUpdated(resourceName).catch((error: unknown) => {
          if (error instanceof GbpApiError && error.status === 404) return null;
          throw error;
        });
        if (waiting?.fields.includes("serviceItems")) {
          throw new GbpApiError(
            "Google has service updates you have not reviewed. Review them on Google first.",
            null
          );
        }
        const read = new URL(`/v1/${tail}`, config.businessInformationRoot);
        read.searchParams.set("readMask", "serviceItems,categories");
        const current = await getJson(read, serviceItemsReadSchema);
        const primary = current.categories?.primaryCategory;
        const built = buildServiceItems(
          current.serviceItems ?? [],
          primary?.name ?? "",
          patch.addServices,
          (primary?.serviceTypes ?? []).flatMap((t) =>
            t.displayName ? [t.displayName] : []
          )
        );
        if (built.added > 0) serviceItems = built.items;
      }
      const hasOtherFields =
        patch.description !== undefined ||
        patch.websiteUri !== undefined ||
        patch.primaryPhone !== undefined ||
        patch.regularHours !== undefined ||
        patch.categories !== undefined;
      // Only duplicates were asked for: nothing to send, and nothing changed.
      if (!hasOtherFields && serviceItems === undefined) return;
      const { updateMask, body } = buildLocationPatch(
        patch,
        additionalPhones,
        serviceItems
      );
      const url = new URL(`/v1/${tail}`, config.businessInformationRoot);
      url.searchParams.set("updateMask", updateMask);
      await requestJson("PATCH", url, locationAckSchema, body);
    },
    async searchCategories(query, options) {
      const text = query.trim().replace(/\s+/g, " ");
      if (!CATEGORY_QUERY.test(text)) {
        throw new GbpApiError("Enter at least two letters to search categories", null);
      }
      if (!REGION_CODE.test(options.regionCode) || !LANGUAGE_CODE.test(options.languageCode)) {
        throw new GbpApiError("Invalid region or language", null);
      }
      const url = new URL("/v1/categories", config.businessInformationRoot);
      url.searchParams.set("regionCode", options.regionCode);
      url.searchParams.set("languageCode", options.languageCode);
      url.searchParams.set("view", "BASIC");
      url.searchParams.set("filter", `displayName=${text}`);
      url.searchParams.set("pageSize", String(CATEGORY_SEARCH_PAGE_SIZE));
      const page = await getJson(url, categoriesPageSchema);
      return (page.categories ?? []).flatMap((c) =>
        c.name && CATEGORY_ID.test(c.name)
          ? [{ id: c.name, displayName: c.displayName?.trim() || c.name }]
          : []
      );
    },
    async listReviews(locationResourceName) {
      const parent = await resolveLocationParent(locationResourceName);
      const reviews: GbpReview[] = [];
      let pageToken: string | undefined;

      for (let page = 0; page < MAX_REVIEW_PAGES; page += 1) {
        const url = new URL(`/v4/${parent}/reviews`, config.myBusinessRoot);
        url.searchParams.set("pageSize", String(REVIEWS_PAGE_SIZE));
        url.searchParams.set("orderBy", "updateTime desc");
        if (pageToken) url.searchParams.set("pageToken", pageToken);

        const result = await getJson(url, reviewsPageSchema);
        for (const wire of result.reviews ?? []) {
          reviews.push(toGbpReview(wire));
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return reviews;
    },
    async replyToReview(reviewName, comment) {
      if (!REVIEW_NAME.test(reviewName)) {
        throw new GbpApiError("Invalid review name", null);
      }
      const trimmed = comment.trim();
      if (!trimmed) throw new GbpApiError("Reply comment is empty", null);

      const url = new URL(`/v4/${reviewName}/reply`, config.myBusinessRoot);
      await requestJson("PUT", url, reviewReplyAckSchema, { comment: trimmed });
    },
    async deleteReviewReply(reviewName) {
      if (!REVIEW_NAME.test(reviewName)) {
        throw new GbpApiError("Invalid review name", null);
      }
      const url = new URL(`/v4/${reviewName}/reply`, config.myBusinessRoot);
      await requestJson("DELETE", url, deleteReviewReplyAckSchema);
    },
    async getPerformance(locationResourceName, range, metrics) {
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const requested = metrics?.length
        ? metrics
        : DEFAULT_PERFORMANCE_METRICS;

      const url = new URL(
        `/v1/${tail}:fetchMultiDailyMetricsTimeSeries`,
        config.performanceRoot
      );
      for (const metric of requested) {
        url.searchParams.append("dailyMetrics", metric);
      }
      url.searchParams.set(
        "dailyRange.start_date.year",
        String(range.startDate.year)
      );
      url.searchParams.set(
        "dailyRange.start_date.month",
        String(range.startDate.month)
      );
      url.searchParams.set(
        "dailyRange.start_date.day",
        String(range.startDate.day)
      );
      url.searchParams.set(
        "dailyRange.end_date.year",
        String(range.endDate.year)
      );
      url.searchParams.set(
        "dailyRange.end_date.month",
        String(range.endDate.month)
      );
      url.searchParams.set(
        "dailyRange.end_date.day",
        String(range.endDate.day)
      );

      const wire = await getJson(url, performanceMultiSeriesSchema);
      return toGbpPerformanceSnapshot({
        locationResourceName: tail,
        range,
        wire,
        requested,
      });
    },
    async getSearchKeywords(locationResourceName, range) {
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const keywords: GbpSearchKeyword[] = [];
      let pageToken: string | undefined;
      // A few pages are plenty: the card shows the top phrases, and a runaway token loop must end.
      for (let page = 0; page < 5; page += 1) {
        const url = new URL(
          `/v1/${tail}/searchkeywords/impressions/monthly`,
          config.performanceRoot
        );
        // The reference's own example uses these snake_case names.
        url.searchParams.set("monthlyRange.start_month.year", String(range.startMonth.year));
        url.searchParams.set("monthlyRange.start_month.month", String(range.startMonth.month));
        url.searchParams.set("monthlyRange.end_month.year", String(range.endMonth.year));
        url.searchParams.set("monthlyRange.end_month.month", String(range.endMonth.month));
        url.searchParams.set("pageSize", "100");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, searchKeywordsPageSchema);
        for (const wire of result.searchKeywordsCounts ?? []) {
          const keyword = wire.searchKeyword.trim();
          if (!keyword) continue;
          const exact = Number(wire.insightsValue?.value);
          const ceiling = Number(wire.insightsValue?.threshold);
          if (wire.insightsValue?.value !== undefined && Number.isFinite(exact)) {
            keywords.push({ keyword, count: exact, belowThreshold: null });
          } else if (wire.insightsValue?.threshold !== undefined && Number.isFinite(ceiling)) {
            keywords.push({ keyword, count: null, belowThreshold: ceiling });
          }
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return { locationResourceName: tail, range, keywords };
    },
    async createLocalPost(locationResourceName, post) {
      const parent = await resolveLocationParent(locationResourceName);
      const summary = post.summary.trim();
      if (!summary) throw new GbpApiError("Post summary is empty", null);
      const body: Record<string, unknown> = {
        languageCode: "en",
        summary,
        topicType: post.topicType ?? "STANDARD",
      };
      const topic = post.topicType ?? "STANDARD";
      const cta = post.callToActionUrl?.trim();
      // A link with no type is a Learn more button (how posts were stored before there were choices).
      const buttonType = post.callToActionType ?? (cta ? "LEARN_MORE" : null);
      // Google ignores the button on an OFFER post, so none is sent.
      if (buttonType && topic !== "OFFER") {
        if (buttonType === "CALL") {
          // Google leaves the link unset for CALL and dials the listing's own number.
          body.callToAction = { actionType: "CALL" };
        } else {
          if (!cta) throw new GbpApiError("This post button needs a link", null);
          body.callToAction = { actionType: buttonType, url: cta };
        }
      }
      if (topic !== "STANDARD") {
        // Google rejects EVENT/OFFER without a schedule; fail before the request.
        if (!post.event) {
          throw new GbpApiError(`A ${topic} post needs a title and dates`, null);
        }
        body.event = toWireEvent(post.event);
        if (topic === "OFFER" && post.offer) body.offer = toWireOffer(post.offer);
      }
      const image = post.imageUrl?.trim();
      if (image) {
        // Google fetches this URL itself, so it must be public https.
        if (!/^https:\/\//i.test(image)) {
          throw new GbpApiError("Post photo must be a public https URL", null);
        }
        body.media = [{ mediaFormat: "PHOTO", sourceUrl: image }];
      }
      const url = new URL(`/v4/${parent}/localPosts`, config.myBusinessRoot);
      const wire = await requestJson("POST", url, wireLocalPostSchema, body);
      return toGbpLocalPost(wire);
    },
    async getLocalPost(postName) {
      if (!LOCAL_POST_NAME.test(postName)) {
        throw new GbpApiError("Invalid local post name", null);
      }
      const url = new URL(`/v4/${postName}`, config.myBusinessRoot);
      try {
        const wire = await getJson(url, wireLocalPostSchema);
        return toGbpLocalPost(wire);
      } catch (error) {
        if (error instanceof GbpApiError && error.status === 404) return null;
        throw error;
      }
    },
    async listLocalPosts(locationResourceName) {
      const parent = await resolveLocationParent(locationResourceName);
      const posts: GbpLocalPost[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_POST_PAGES; page += 1) {
        const url = new URL(`/v4/${parent}/localPosts`, config.myBusinessRoot);
        url.searchParams.set("pageSize", String(POSTS_PAGE_SIZE));
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, localPostsPageSchema);
        for (const wire of result.localPosts ?? []) {
          posts.push(toGbpLocalPost(wire));
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return posts;
    },
    async createMedia(locationResourceName, media) {
      const parent = await resolveLocationParent(locationResourceName);
      const category = media.category ?? "ADDITIONAL";
      const body: Record<string, unknown> = {
        mediaFormat: media.mediaFormat,
        locationAssociation: { category },
      };
      if (media.bytes) {
        // Direct upload (three steps): ask Google for an upload reference, send the photo into it,
        // then create the media item from that reference.
        if (media.bytes.length === 0) throw new GbpApiError("Photo is empty", null);
        const start = await requestJson(
          "POST",
          new URL(`/v4/${parent}/media:startUpload`, config.myBusinessRoot),
          mediaDataRefSchema
        );
        await uploadBytes(
          new URL(`/upload/v1/media/${encodeURIComponent(start.resourceName)}`, config.myBusinessRoot),
          media.bytes,
          media.contentType
        );
        body.dataRef = { resourceName: start.resourceName };
      } else {
        const sourceUrl = media.sourceUrl.trim();
        if (!sourceUrl) throw new GbpApiError("Media sourceUrl is empty", null);
        body.sourceUrl = sourceUrl;
      }
      // Per Google's reference a description can be set only on a non-cover photo.
      const description = media.description?.trim();
      if (description && category !== "COVER") body.description = description;
      const url = new URL(`/v4/${parent}/media`, config.myBusinessRoot);
      const wire = await requestJson("POST", url, wireMediaItemSchema, body);
      return toGbpMediaItem(wire);
    },
    async getMedia(mediaName) {
      if (!MEDIA_NAME.test(mediaName)) {
        throw new GbpApiError("Invalid media name", null);
      }
      const url = new URL(`/v4/${mediaName}`, config.myBusinessRoot);
      try {
        const wire = await getJson(url, wireMediaItemSchema);
        return toGbpMediaItem(wire);
      } catch (error) {
        if (error instanceof GbpApiError && error.status === 404) return null;
        throw error;
      }
    },
    async listMedia(locationResourceName) {
      const parent = await resolveLocationParent(locationResourceName);
      const items: GbpMediaItem[] = [];
      let total: number | null = null;
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_MEDIA_PAGES; page += 1) {
        const url = new URL(`/v4/${parent}/media`, config.myBusinessRoot);
        url.searchParams.set("pageSize", String(MEDIA_PAGE_SIZE));
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, mediaPageSchema);
        total = result.totalMediaItemCount ?? total;
        for (const wire of result.mediaItems ?? []) {
          items.push(toGbpMediaItem(wire));
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return { items, total };
    },
    async deleteMedia(mediaName) {
      if (!MEDIA_NAME.test(mediaName)) {
        throw new GbpApiError("Invalid media name", null);
      }
      const url = new URL(`/v4/${mediaName}`, config.myBusinessRoot);
      await requestJson("DELETE", url, deleteReviewReplyAckSchema);
    },
    async getAttributes(locationResourceName) {
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const url = new URL(`/v1/${tail}/attributes`, config.businessInformationRoot);
      return toGbpAttributeValues(await getJson(url, attributesReadSchema));
    },
    async listAttributeMetadata(locationResourceName) {
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const metas: GbpAttributeMeta[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_ATTRIBUTE_PAGES; page += 1) {
        // With `parent` set, Google refuses region, language and category parameters.
        const url = new URL("/v1/attributes", config.businessInformationRoot);
        url.searchParams.set("parent", tail);
        url.searchParams.set("pageSize", String(ATTRIBUTE_PAGE_SIZE));
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const result = await getJson(url, attributeMetadataPageSchema);
        metas.push(...toGbpAttributeMetas(result));
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return metas;
    },
    async updateAttributes(locationResourceName, patch) {
      const tail = LOCATION_TAIL.exec(locationResourceName)?.[1];
      if (!tail) throw new GbpApiError("Invalid location name", null);
      const { attributeMask, body } = buildAttributesUpdate(tail, patch);
      const url = new URL(`/v1/${tail}/attributes`, config.businessInformationRoot);
      url.searchParams.set("attributeMask", attributeMask);
      await requestJson("PATCH", url, attributesAckSchema, body);
    },
  };
}
