import type {
  GbpCallbackInput,
  GbpCapabilities,
  GbpAttributeMeta,
  GbpAttributePatch,
  GbpAttributeValue,
  GbpCategory,
  GbpConnectStart,
  GbpGrantStatus,
  GbpLocalPost,
  GbpLocalPostCreate,
  GbpLocation,
  GbpLocationPatch,
  GbpMediaCreate,
  GbpMediaItem,
  GbpMediaList,
  GbpOwnerContext,
  GbpMonthlyRange,
  GbpPerformanceRange,
  GbpPlaceActionLink,
  GbpPlaceActionLinkCreate,
  GbpPlaceActionTypeOption,
  GbpPerformanceSnapshot,
  GbpProviderId,
  GbpReview,
  GbpSearchKeywords,
  GbpVerificationState,
} from "@/server/channels/gbp/types";

/**
 * The seam between FoundNearBy and any Google Business Profile backend.
 *
 * Contract rules (so real Google replaces the sandbox by changing env only,
 * with no product-code change; see `getGbpProvider`):
 *  - Methods accept FoundNearBy context and return domain types only; tokens,
 *    hosts and wire JSON never cross this boundary.
 *  - Each provider resolves its own credentials from `GbpOwnerContext`.
 *  - Unsupported operations throw `GbpUnsupportedError`; failures surface as
 *    `GbpError` subclasses, never raw `Response`s.
 *  - Writes (`updateLocation`, `replyToReview`, `deleteReviewReply`,
 *    `createLocalPost`, `createMedia`, `deleteMedia`) are called only by the
 *    approved-action runner, with the exact payload the owner approved. Never
 *    call them from a request handler, a render, an LLM, or without an
 *    owner-approved `Action`.
 */
export interface GbpProvider {
  readonly id: GbpProviderId;
  /** Honest label for the UI, e.g. "GBP Sandbox (test data)". */
  readonly displayName: string;
  /** True for providers that serve fake data; the UI must say so. */
  readonly isSandbox: boolean;
  /** True when this deployment has what the provider needs to run. */
  isConfigured(): boolean;
  capabilities(): GbpCapabilities;
  /** Start the owner-approved connection (ready now, or a consent redirect). */
  beginConnect(owner: GbpOwnerContext): Promise<GbpConnectStart>;
  /**
   * Finish a consent redirect: verify `state`, exchange the code, store the
   * grant for this organization. Throws `GbpAuthError` when the owner denied or
   * the exchange failed, and `GbpUnsupportedError` for providers with no
   * consent screen.
   */
  completeConnect(
    owner: GbpOwnerContext,
    input: GbpCallbackInput
  ): Promise<void>;
  /** Does this workspace hold an owner-given grant? One cheap lookup, no network. */
  grantStatus(owner: GbpOwnerContext): Promise<GbpGrantStatus>;
  /**
   * Withdraw the owner's grant: ask the backend to revoke it when it supports
   * that (best effort) and always forget it locally, so access ends here even
   * if the backend is unreachable. Idempotent. Throws `GbpUnsupportedError` for
   * providers with no owner grant.
   */
  disconnect(owner: GbpOwnerContext): Promise<void>;
  /** Every location the owner can manage (bounded; never unbounded paging). */
  listLocations(owner: GbpOwnerContext): Promise<readonly GbpLocation[]>;
  /**
   * The precise standing of one listing (needs verification, code pending, under review,
   * duplicate, suspended, verified). Read-only and starts nothing. A backend that cannot say
   * (the local replica, the hosted sandbox) answers `unknown`.
   */
  getVerificationState(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpVerificationState>;
  /**
   * Update description / website / phone on one location. Gated by
   * `capabilities().writeProfile`: a backend without it throws
   * `GbpUnsupportedError` (never a silent success). Resolves when the backend
   * accepted the change; that is "submitted", not "verified". Callers confirm
   * by reading the location back. Safe to retry: it sets fields, it does not
   * append.
   */
  updateLocation(
    owner: GbpOwnerContext,
    resourceName: string,
    patch: GbpLocationPatch
  ): Promise<void>;
  /**
   * Search Google's category list by name (the owner's category picker). Gated by
   * `capabilities().categories`; a backend without it throws `GbpUnsupportedError`.
   * Reads only. Callers must debounce typing and limit searches (quota is per project).
   */
  searchCategories(
    owner: GbpOwnerContext,
    query: string,
    options?: { regionCode?: string; languageCode?: string }
  ): Promise<readonly GbpCategory[]>;
  /**
   * List reviews for one location (`locations/{id}` or full parent path).
   * Gated by `capabilities().reviews`. Bounded pages; never unbounded.
   */
  listReviews(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpReview[]>;
  /**
   * Create or replace the owner reply on one review. Gated by
   * `capabilities().reviewReplies`. Resolves when the backend accepted the
   * comment (submitted); callers verify by listing/getting the review again.
   */
  replyToReview(
    owner: GbpOwnerContext,
    reviewName: string,
    comment: string
  ): Promise<void>;
  /**
   * Delete the owner reply on one review. Gated by `capabilities().reviewReplies`.
   * Resolves when the backend accepted the delete (submitted); callers verify
   * by listing the review again (replyComment should be null).
   */
  deleteReviewReply(
    owner: GbpOwnerContext,
    reviewName: string
  ): Promise<void>;
  /**
   * Aggregated Performance metrics for one location over a bounded date range.
   * Gated by `capabilities().performance`. Read-only.
   */
  getPerformance(
    owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpPerformanceRange
  ): Promise<GbpPerformanceSnapshot>;
  /**
   * The phrases people searched to find one location, by month range, read live from Google (never
   * stored: Google's storage rules). Gated by `capabilities().performance`. Read-only.
   */
  getSearchKeywords(
    owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpMonthlyRange
  ): Promise<GbpSearchKeywords>;
  /**
   * The booking and ordering link types Google offers this location (an empty list when it offers
   * none: most listings are offered few). Gated by `capabilities().placeActions`. Read-only.
   */
  listPlaceActionTypes(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpPlaceActionTypeOption[]>;
  /** The location's booking and ordering links, ours and partners'. Gated by `placeActions`. Read-only. */
  listPlaceActionLinks(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpPlaceActionLink[]>;
  /**
   * Add one booking or ordering link. Gated by `placeActions`. Resolves with the created link
   * (submitted); callers verify by listing the links again. Not retried by the adapter on a server error.
   */
  createPlaceActionLink(
    owner: GbpOwnerContext,
    locationResourceName: string,
    link: GbpPlaceActionLinkCreate
  ): Promise<GbpPlaceActionLink>;
  /**
   * Create a local post (STANDARD, EVENT or OFFER) under one location. Gated by
   * `capabilities().posts`. Resolves with the stored post (submitted); callers
   * verify with `getLocalPost` / `listLocalPosts`. A `post.imageUrl` needs
   * `capabilities().postMedia`; without it the backend throws
   * `GbpUnsupportedError` rather than dropping the photo silently. An EVENT or
   * OFFER topic needs `capabilities().postEvents` and a `post.event`.
   */
  createLocalPost(
    owner: GbpOwnerContext,
    locationResourceName: string,
    post: GbpLocalPostCreate
  ): Promise<GbpLocalPost>;
  /** Read one local post by full resource name. Gated by `capabilities().posts`. */
  getLocalPost(
    owner: GbpOwnerContext,
    postName: string
  ): Promise<GbpLocalPost | null>;
  /** List recent local posts for one location (bounded). */
  listLocalPosts(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpLocalPost[]>;
  /**
   * Create a PHOTO media item from a source URL. Gated by `capabilities().media`.
   * Resolves when accepted (submitted); callers verify with `getMedia` / `listMedia`.
   */
  createMedia(
    owner: GbpOwnerContext,
    locationResourceName: string,
    media: GbpMediaCreate
  ): Promise<GbpMediaItem>;
  /** Read one media item by full resource name. Gated by `capabilities().media`. */
  getMedia(
    owner: GbpOwnerContext,
    mediaName: string
  ): Promise<GbpMediaItem | null>;
  /** List media for one location (bounded), with Google's own total count. */
  listMedia(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpMediaList>;
  /**
   * Delete one media item. Gated by `capabilities().media`. Resolves when the
   * backend accepted the delete (submitted).
   */
  deleteMedia(owner: GbpOwnerContext, mediaName: string): Promise<void>;
  /**
   * The attributes currently set on one location. Reads only. Gated by
   * `capabilities().attributes`.
   */
  getAttributes(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpAttributeValue[]>;
  /**
   * The attributes this location's category allows (what may be offered for
   * editing). Reads only. Gated by `capabilities().attributes`.
   */
  listAttributeMetadata(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpAttributeMeta[]>;
  /**
   * Update only the attributes in the patch; Google leaves every other attribute
   * alone. Gated by `capabilities().attributes` and `writeProfile`. Called only by
   * the approved-action runner.
   */
  updateAttributes(
    owner: GbpOwnerContext,
    locationResourceName: string,
    patch: GbpAttributePatch
  ): Promise<void>;
}
