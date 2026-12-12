import "server-only";

import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import {
  GbpApiError,
  GbpAuthError,
  GbpNotConfiguredError,
  GbpNotConnectedError,
  GbpOAuthError,
  GbpUnsupportedError,
} from "@/server/channels/gbp/errors";
import type {
  GbpOAuthBackend,
  GbpOAuthIdentity,
} from "@/server/channels/gbp/oauth/backend";
import { createOAuthState, createPkce } from "@/server/channels/gbp/oauth/pkce";
import {
  exchangeAuthorizationCode,
  refreshAccessToken,
  revokeRefreshToken,
} from "@/server/channels/gbp/oauth/token-client";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { GbpTokenStore } from "@/server/channels/gbp/token-store";
import {
  localCreateMedia,
  localDeleteMedia,
  localGetMedia,
  localListMedia,
} from "@/server/channels/gbp/local/media-store";
import {
  localCreatePost,
  localGetPost,
  localListPosts,
} from "@/server/channels/gbp/local/posts-store";
import { GBP_DEFAULT_CATEGORY_LOCALE } from "@/server/channels/gbp/types";
import type {
  GbpAttributeMeta,
  GbpAttributePatch,
  GbpAttributeValue,
  GbpCallbackInput,
  GbpCategory,
  GbpCapabilities,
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
  GbpReview,
  GbpSearchKeywords,
  GbpVerificationState,
} from "@/server/channels/gbp/types";
import { createGbpRestClient, type GbpRestClient } from "@/server/channels/gbp/wire/client";

/** How long an owner has to finish the consent screen before the flow expires. */
const PENDING_TTL_MS = 10 * 60 * 1000;

const pendingSchema = z.object({
  provider: z.string().min(1),
  state: z.string().min(1),
  verifier: z.string().min(1),
  organizationId: z.string().min(1),
  expiresAt: z.number(),
});

type Pending = z.infer<typeof pendingSchema>;

export type OAuthGbpDeps = {
  backend: GbpOAuthBackend;
  store: GbpTokenStore;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  /** Injected in tests. */
  now?: () => number;
};

/** Constant-time string comparison; false for different lengths. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * The consent-flow GBP adapter for every Google-shaped backend: real Google
 * and the hosted sandbox. The owner approves access on the backend's own
 * screen (authorization code + PKCE), we keep only an encrypted refresh token
 * per organization and provider, and each API call uses a short-lived access
 * token minted from it.
 *
 * Nothing here knows which backend it is talking to. Hosts, credentials and
 * identity arrive through `GbpOAuthIdentity` / `GbpOAuthBackend` (built from
 * env by the factory), which is what makes the sandbox-to-Google cutover an
 * env change only.
 *
 * Safety: the access token is only ever sent to the backend's own API roots,
 * and `state`, PKCE, the provider and the organization binding are all
 * checked before a code is exchanged.
 */
export class OAuthGbpProvider implements GbpProvider {
  readonly id: GbpOAuthIdentity["id"];
  readonly displayName: string;
  readonly isSandbox: boolean;
  private readonly identityCapabilities: GbpCapabilities;

  constructor(
    identity: GbpOAuthIdentity,
    private readonly deps: OAuthGbpDeps | null
  ) {
    this.id = identity.id;
    this.displayName = identity.displayName;
    this.isSandbox = identity.isSandbox;
    this.identityCapabilities = identity.capabilities;
  }

  isConfigured(): boolean {
    return this.deps !== null;
  }

  capabilities(): GbpCapabilities {
    return this.identityCapabilities;
  }

  private requireDeps(): OAuthGbpDeps {
    if (!this.deps) {
      throw new GbpNotConfiguredError(`${this.displayName} sign-in is not configured`);
    }
    return this.deps;
  }

  async beginConnect(owner: GbpOwnerContext): Promise<GbpConnectStart> {
    const { backend, store, now = Date.now } = this.requireDeps();

    // Already consented: go straight to the location picker.
    if (await store.get(owner.organizationId)) return { kind: "ready" };

    const pkce = createPkce();
    const state = createOAuthState();
    const pending: Pending = {
      provider: this.id,
      state,
      verifier: pkce.verifier,
      organizationId: owner.organizationId,
      expiresAt: now() + PENDING_TTL_MS,
    };

    const url = new URL(backend.authorizeUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", backend.clientId);
    url.searchParams.set("redirect_uri", backend.redirectUri);
    url.searchParams.set("scope", backend.scope);
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", pkce.challenge);
    url.searchParams.set("code_challenge_method", "S256");
    // Google only issues a refresh token for offline access with a fresh consent.
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");

    return {
      kind: "redirect",
      url: url.toString(),
      pending: encryptSecret(JSON.stringify(pending), backend.encryptionKey),
    };
  }

  async completeConnect(
    owner: GbpOwnerContext,
    input: GbpCallbackInput
  ): Promise<void> {
    const { backend, store, fetchImpl, now = Date.now } = this.requireDeps();
    const { params } = input;

    if (params.get("error")) {
      throw new GbpAuthError("The owner did not approve access");
    }
    const code = params.get("code");
    const state = params.get("state");
    if (!input.pending || !code || !state) {
      throw new GbpAuthError("The sign-in response was incomplete");
    }

    const decrypted = decryptSecret(input.pending, backend.encryptionKey);
    let pending: Pending | null = null;
    if (decrypted) {
      try {
        const parsed = pendingSchema.safeParse(JSON.parse(decrypted));
        pending = parsed.success ? parsed.data : null;
      } catch {
        pending = null;
      }
    }

    // Order matters: nothing is exchanged until the browser, provider,
    // organization and time window all match the flow we started.
    if (!pending || pending.expiresAt < now()) {
      throw new GbpAuthError("The sign-in expired. Please start again.");
    }
    if (!safeEqual(pending.state, state)) {
      throw new GbpAuthError("The sign-in response did not match this browser");
    }
    if (pending.provider !== this.id) {
      throw new GbpAuthError("The sign-in was started for a different Google connection");
    }
    if (pending.organizationId !== owner.organizationId) {
      throw new GbpAuthError("The sign-in belongs to a different workspace");
    }

    const grant = await exchangeAuthorizationCode(
      backend,
      { code, codeVerifier: pending.verifier },
      fetchImpl
    );
    if (!grant.refreshToken) {
      throw new GbpApiError("The sign-in did not return a refresh token", null);
    }
    await store.save(owner.organizationId, grant.refreshToken, grant.scope);
  }

  async grantStatus(owner: GbpOwnerContext): Promise<GbpGrantStatus> {
    const { store } = this.requireDeps();
    return (await store.get(owner.organizationId)) ? "connected" : "not_connected";
  }

  async disconnect(owner: GbpOwnerContext): Promise<void> {
    const { backend, store, fetchImpl } = this.requireDeps();
    const refreshToken = await store.get(owner.organizationId);
    if (!refreshToken) return;

    try {
      await revokeRefreshToken(backend, refreshToken, fetchImpl);
    } catch (error) {
      // Revocation is best effort: the owner asked to disconnect, so the grant
      // is dropped here regardless. Log the class only (never a token).
      console.error("GBP revoke failed", {
        provider: this.id,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
    await store.remove(owner.organizationId);
  }

  /**
   * Mint a short-lived access token from this organization's stored grant and
   * return a REST client bound to it. Shared by reads and writes so both go
   * through the same revoked-grant handling.
   */
  private async restClientFor(owner: GbpOwnerContext): Promise<GbpRestClient> {
    const { backend, store, fetchImpl } = this.requireDeps();

    const refreshToken = await store.get(owner.organizationId);
    if (!refreshToken) {
      throw new GbpNotConnectedError("Google is not connected for this workspace");
    }

    let grant;
    try {
      grant = await refreshAccessToken(backend, refreshToken, fetchImpl);
    } catch (error) {
      // The owner revoked access or the grant expired: forget it so the UI
      // offers "Connect" again instead of failing on every visit.
      if (error instanceof GbpOAuthError && error.code === "invalid_grant") {
        await store.remove(owner.organizationId);
        throw new GbpNotConnectedError("The Google connection was revoked");
      }
      throw error;
    }
    // Keep a rotated refresh token if the server ever starts issuing one.
    if (grant.refreshToken && grant.refreshToken !== refreshToken) {
      await store.save(owner.organizationId, grant.refreshToken, grant.scope);
    }

    return createGbpRestClient({
      accountManagementRoot: backend.accountManagementRoot,
      businessInformationRoot: backend.businessInformationRoot,
      myBusinessRoot: backend.myBusinessRoot,
      performanceRoot: backend.performanceRoot,
      verificationsRoot: backend.verificationsRoot,
      placeActionsRoot: backend.placeActionsRoot,
      getBearerToken: async () => grant.accessToken,
      fetchImpl,
    });
  }

  async listLocations(
    owner: GbpOwnerContext
  ): Promise<readonly GbpLocation[]> {
    return (await this.restClientFor(owner)).listLocations();
  }

  async getVerificationState(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpVerificationState> {
    try {
      return await (await this.restClientFor(owner)).getVerificationState(locationResourceName);
    } catch (error) {
      // A backend with no verification endpoint (the sandbox) simply does not say.
      if (error instanceof GbpUnsupportedError) return { kind: "unknown", hasBusinessAuthority: null };
      throw error;
    }
  }

  async updateLocation(
    owner: GbpOwnerContext,
    resourceName: string,
    patch: GbpLocationPatch
  ): Promise<void> {
    if (this.identityCapabilities.writeProfile !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot update profiles`);
    }
    if (patch.addServices && this.identityCapabilities.services !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot update services`);
    }
    if (patch.categories && this.identityCapabilities.categories !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot update categories`);
    }
    await (await this.restClientFor(owner)).updateLocation(resourceName, patch);
  }

  async searchCategories(
    owner: GbpOwnerContext,
    query: string,
    options?: { regionCode?: string; languageCode?: string }
  ): Promise<readonly GbpCategory[]> {
    if (this.identityCapabilities.categories !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no category list`);
    }
    return (await this.restClientFor(owner)).searchCategories(query, {
      ...GBP_DEFAULT_CATEGORY_LOCALE,
      ...options,
    });
  }

  async listReviews(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpReview[]> {
    if (this.identityCapabilities.reviews !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot list reviews`);
    }
    return (await this.restClientFor(owner)).listReviews(locationResourceName);
  }

  async replyToReview(
    owner: GbpOwnerContext,
    reviewName: string,
    comment: string
  ): Promise<void> {
    if (this.identityCapabilities.reviewReplies !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot reply to reviews`);
    }
    await (await this.restClientFor(owner)).replyToReview(reviewName, comment);
  }

  async deleteReviewReply(
    owner: GbpOwnerContext,
    reviewName: string
  ): Promise<void> {
    if (this.identityCapabilities.reviewReplies !== "supported") {
      throw new GbpUnsupportedError(
        `${this.displayName} cannot delete review replies`
      );
    }
    await (await this.restClientFor(owner)).deleteReviewReply(reviewName);
  }

  async getPerformance(
    owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpPerformanceRange
  ): Promise<GbpPerformanceSnapshot> {
    if (this.identityCapabilities.performance !== "supported") {
      throw new GbpUnsupportedError(
        `${this.displayName} cannot read performance metrics`
      );
    }
    return (await this.restClientFor(owner)).getPerformance(
      locationResourceName,
      range
    );
  }

  async listPlaceActionTypes(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpPlaceActionTypeOption[]> {
    if (this.identityCapabilities.placeActions !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no booking or ordering links`);
    }
    return (await this.restClientFor(owner)).listPlaceActionTypes(locationResourceName);
  }

  async listPlaceActionLinks(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpPlaceActionLink[]> {
    if (this.identityCapabilities.placeActions !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no booking or ordering links`);
    }
    return (await this.restClientFor(owner)).listPlaceActionLinks(locationResourceName);
  }

  async createPlaceActionLink(
    owner: GbpOwnerContext,
    locationResourceName: string,
    link: GbpPlaceActionLinkCreate
  ): Promise<GbpPlaceActionLink> {
    if (this.identityCapabilities.placeActions !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no booking or ordering links`);
    }
    return (await this.restClientFor(owner)).createPlaceActionLink(locationResourceName, link);
  }

  async getSearchKeywords(
    owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpMonthlyRange
  ): Promise<GbpSearchKeywords> {
    if (this.identityCapabilities.performance !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot read search keywords`);
    }
    return (await this.restClientFor(owner)).getSearchKeywords(locationResourceName, range);
  }

  async createLocalPost(
    owner: GbpOwnerContext,
    locationResourceName: string,
    post: GbpLocalPostCreate
  ): Promise<GbpLocalPost> {
    if (this.identityCapabilities.posts !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot create posts`);
    }
    if (
      post.topicType &&
      post.topicType !== "STANDARD" &&
      this.identityCapabilities.postEvents !== "supported"
    ) {
      throw new GbpUnsupportedError(
        `${this.displayName} cannot create event or offer posts`
      );
    }
    if (post.imageUrl && this.identityCapabilities.postMedia !== "supported") {
      throw new GbpUnsupportedError(
        `${this.displayName} cannot attach photos to posts`
      );
    }
    // Sandbox OAuth: hosted API still 501s — use FoundNearBy mock until it ships.
    if (this.isSandbox) {
      return localCreatePost(locationResourceName, post);
    }
    return (await this.restClientFor(owner)).createLocalPost(
      locationResourceName,
      post
    );
  }

  async getLocalPost(
    owner: GbpOwnerContext,
    postName: string
  ): Promise<GbpLocalPost | null> {
    if (this.identityCapabilities.posts !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot read posts`);
    }
    if (this.isSandbox) return localGetPost(postName);
    return (await this.restClientFor(owner)).getLocalPost(postName);
  }

  async listLocalPosts(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpLocalPost[]> {
    if (this.identityCapabilities.posts !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot list posts`);
    }
    if (this.isSandbox) return localListPosts(locationResourceName);
    return (await this.restClientFor(owner)).listLocalPosts(
      locationResourceName
    );
  }

  async createMedia(
    owner: GbpOwnerContext,
    locationResourceName: string,
    media: GbpMediaCreate
  ): Promise<GbpMediaItem> {
    if (this.identityCapabilities.media !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot create media`);
    }
    if (this.isSandbox) {
      return localCreateMedia(locationResourceName, media);
    }
    return (await this.restClientFor(owner)).createMedia(
      locationResourceName,
      media
    );
  }

  async getMedia(
    owner: GbpOwnerContext,
    mediaName: string
  ): Promise<GbpMediaItem | null> {
    if (this.identityCapabilities.media !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot read media`);
    }
    if (this.isSandbox) return localGetMedia(mediaName);
    return (await this.restClientFor(owner)).getMedia(mediaName);
  }

  async listMedia(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpMediaList> {
    if (this.identityCapabilities.media !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot list media`);
    }
    if (this.isSandbox) {
      const items = localListMedia(locationResourceName);
      return { items, total: items.length };
    }
    return (await this.restClientFor(owner)).listMedia(locationResourceName);
  }

  async deleteMedia(owner: GbpOwnerContext, mediaName: string): Promise<void> {
    if (this.identityCapabilities.media !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} cannot delete media`);
    }
    if (this.isSandbox) {
      if (!localDeleteMedia(mediaName)) {
        throw new GbpUnsupportedError("Media item not found in mock store");
      }
      return;
    }
    await (await this.restClientFor(owner)).deleteMedia(mediaName);
  }

  async getAttributes(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpAttributeValue[]> {
    if (this.identityCapabilities.attributes !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no attributes`);
    }
    return (await this.restClientFor(owner)).getAttributes(locationResourceName);
  }

  async listAttributeMetadata(
    owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpAttributeMeta[]> {
    if (this.identityCapabilities.attributes !== "supported") {
      throw new GbpUnsupportedError(`${this.displayName} has no attribute list`);
    }
    return (await this.restClientFor(owner)).listAttributeMetadata(locationResourceName);
  }

  async updateAttributes(
    owner: GbpOwnerContext,
    locationResourceName: string,
    patch: GbpAttributePatch
  ): Promise<void> {
    if (
      this.identityCapabilities.attributes !== "supported" ||
      this.identityCapabilities.writeProfile !== "supported"
    ) {
      throw new GbpUnsupportedError(`${this.displayName} cannot update attributes`);
    }
    await (await this.restClientFor(owner)).updateAttributes(locationResourceName, patch);
  }
}
