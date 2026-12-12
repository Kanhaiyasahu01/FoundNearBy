import "server-only";

import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import {
  GbpNotConfiguredError,
  GbpUnsupportedError,
} from "@/server/channels/gbp/errors";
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
import type { GbpProvider } from "@/server/channels/gbp/provider";
import { parseSandboxOrigin } from "@/server/channels/gbp/sandbox/hosts";
import type {
  GbpAttributeMeta,
  GbpAttributePatch,
  GbpAttributeValue,
  GbpCategory,
  GbpCallbackInput,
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
import { createGbpRestClient } from "@/server/channels/gbp/wire/client";

/** Default sandbox API host (the replica of Google's API, not the OAuth host). */
export const DEFAULT_SANDBOX_API_URL = "https://api.gbpsandbox.com";

export type SandboxConfig = {
  /** Origin only, e.g. `https://api.gbpsandbox.com`. */
  baseUrl: string;
  /** Sandbox API credential. Never a Google token, never sent to Google. */
  apiToken: string;
};

/**
 * Read static-token sandbox settings from env. Returns null (fail closed) when
 * the token is missing, or the base URL is not https, or it points at a Google
 * host. That last check is the guard against ever sending a sandbox token to
 * Google.
 */
export function readSandboxConfig(
  env: Record<string, string | undefined>
): SandboxConfig | null {
  const apiToken = env.GBP_SANDBOX_API_TOKEN?.trim();
  if (!apiToken) return null;

  const baseUrl = parseSandboxOrigin(
    env.GBP_SANDBOX_BASE_URL,
    DEFAULT_SANDBOX_API_URL
  );
  return baseUrl ? { baseUrl, apiToken } : null;
}

/**
 * GBP Sandbox adapter using one server-side API credential. The sandbox
 * replicates Google's wire format on a single host, so this reuses the shared
 * REST client and only supplies the sandbox host and credential. "Connect" is
 * immediate because the credential is a server-wide env token (one sandbox
 * workspace for every owner), not a per-owner consent; for the real consent
 * flow use `SandboxOAuthGbpProvider`.
 */
export class SandboxGbpProvider implements GbpProvider {
  readonly id = "sandbox" as const;
  readonly displayName = "GBP Sandbox (test data)";
  readonly isSandbox = true;

  constructor(private readonly config: SandboxConfig | null) {}

  isConfigured(): boolean {
    return this.config !== null;
  }

  capabilities(): GbpCapabilities {
    return SANDBOX_CAPABILITIES;
  }

  async beginConnect(_owner: GbpOwnerContext): Promise<GbpConnectStart> {
    if (!this.config) throw new GbpNotConfiguredError("GBP Sandbox is not configured");
    return { kind: "ready" };
  }

  async completeConnect(
    _owner: GbpOwnerContext,
    _input: GbpCallbackInput
  ): Promise<void> {
    throw new GbpUnsupportedError(
      "The static-token sandbox has no consent screen; configure the OAuth app to use one"
    );
  }

  async grantStatus(_owner: GbpOwnerContext): Promise<GbpGrantStatus> {
    return "managed";
  }

  async disconnect(_owner: GbpOwnerContext): Promise<void> {
    throw new GbpUnsupportedError(
      "The static-token sandbox uses a server-wide credential, not an owner grant"
    );
  }

  async listLocations(
    _owner: GbpOwnerContext
  ): Promise<readonly GbpLocation[]> {
    const config = this.config;
    if (!config) throw new GbpNotConfiguredError("GBP Sandbox is not configured");

    return this.client().listLocations();
  }

  async updateLocation(
    _owner: GbpOwnerContext,
    resourceName: string,
    patch: GbpLocationPatch
  ): Promise<void> {
    if (patch.addServices && SANDBOX_CAPABILITIES.services !== "supported") {
      throw new GbpUnsupportedError("GBP Sandbox cannot update services");
    }
    if (patch.categories && SANDBOX_CAPABILITIES.categories !== "supported") {
      throw new GbpUnsupportedError("GBP Sandbox cannot update categories");
    }
    return this.client().updateLocation(resourceName, patch);
  }

  async getVerificationState(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpVerificationState> {
    // The hosted sandbox has no verification endpoint: it does not say.
    return { kind: "unknown", hasBusinessAuthority: null };
  }

  async searchCategories(
    _owner: GbpOwnerContext,
    _query: string,
    _options?: { regionCode?: string; languageCode?: string }
  ): Promise<readonly GbpCategory[]> {
    // The hosted sandbox's category endpoints are unverified (see SANDBOX_CAPABILITIES).
    throw new GbpUnsupportedError("GBP Sandbox has no category list");
  }

  async listReviews(
    _owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpReview[]> {
    return this.client().listReviews(locationResourceName);
  }

  async replyToReview(
    _owner: GbpOwnerContext,
    reviewName: string,
    comment: string
  ): Promise<void> {
    return this.client().replyToReview(reviewName, comment);
  }

  async deleteReviewReply(
    _owner: GbpOwnerContext,
    reviewName: string
  ): Promise<void> {
    return this.client().deleteReviewReply(reviewName);
  }

  async getPerformance(
    _owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpPerformanceRange
  ): Promise<GbpPerformanceSnapshot> {
    return this.client().getPerformance(locationResourceName, range);
  }

  async listPlaceActionTypes(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpPlaceActionTypeOption[]> {
    throw new GbpUnsupportedError("The sandbox does not serve booking or ordering links");
  }

  async listPlaceActionLinks(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpPlaceActionLink[]> {
    throw new GbpUnsupportedError("The sandbox does not serve booking or ordering links");
  }

  async createPlaceActionLink(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _link: GbpPlaceActionLinkCreate
  ): Promise<GbpPlaceActionLink> {
    throw new GbpUnsupportedError("The sandbox does not serve booking or ordering links");
  }

  async getSearchKeywords(
    _owner: GbpOwnerContext,
    locationResourceName: string,
    range: GbpMonthlyRange
  ): Promise<GbpSearchKeywords> {
    return this.client().getSearchKeywords(locationResourceName, range);
  }

  /**
   * Hosted Sandbox API still 501s on posts — FoundNearBy mock store fills the
   * gap so product E2E works. Still test data (`isSandbox`); never real Google.
   */
  async createLocalPost(
    _owner: GbpOwnerContext,
    locationResourceName: string,
    post: GbpLocalPostCreate
  ): Promise<GbpLocalPost> {
    if (
      post.topicType &&
      post.topicType !== "STANDARD" &&
      SANDBOX_CAPABILITIES.postEvents !== "supported"
    ) {
      throw new GbpUnsupportedError(
        "GBP Sandbox cannot create event or offer posts"
      );
    }
    if (post.imageUrl && SANDBOX_CAPABILITIES.postMedia !== "supported") {
      throw new GbpUnsupportedError("GBP Sandbox cannot attach photos to posts");
    }
    return localCreatePost(locationResourceName, post);
  }

  async getLocalPost(
    _owner: GbpOwnerContext,
    postName: string
  ): Promise<GbpLocalPost | null> {
    return localGetPost(postName);
  }

  async listLocalPosts(
    _owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<readonly GbpLocalPost[]> {
    return localListPosts(locationResourceName);
  }

  /** Same mock fill as posts until Sandbox media API exists. */
  async createMedia(
    _owner: GbpOwnerContext,
    locationResourceName: string,
    media: GbpMediaCreate
  ): Promise<GbpMediaItem> {
    return localCreateMedia(locationResourceName, media);
  }

  async getMedia(
    _owner: GbpOwnerContext,
    mediaName: string
  ): Promise<GbpMediaItem | null> {
    return localGetMedia(mediaName);
  }

  async listMedia(
    _owner: GbpOwnerContext,
    locationResourceName: string
  ): Promise<GbpMediaList> {
    const items = localListMedia(locationResourceName);
    return { items, total: items.length };
  }

  async deleteMedia(
    _owner: GbpOwnerContext,
    mediaName: string
  ): Promise<void> {
    if (!localDeleteMedia(mediaName)) {
      throw new GbpUnsupportedError("Media item not found in mock store");
    }
  }

  // The hosted sandbox's attribute endpoints are unverified (see SANDBOX_CAPABILITIES).
  async getAttributes(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<readonly GbpAttributeValue[]> {
    throw new GbpUnsupportedError("GBP Sandbox has no attributes");
  }

  async listAttributeMetadata(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<readonly GbpAttributeMeta[]> {
    throw new GbpUnsupportedError("GBP Sandbox has no attribute list");
  }

  async updateAttributes(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _patch: GbpAttributePatch
  ): Promise<void> {
    throw new GbpUnsupportedError("GBP Sandbox cannot update attributes");
  }

  /** Shared REST client for the static-token sandbox (one host for all APIs). */
  private client() {
    const config = this.config;
    if (!config) throw new GbpNotConfiguredError("GBP Sandbox is not configured");
    return createGbpRestClient({
      accountManagementRoot: config.baseUrl,
      businessInformationRoot: config.baseUrl,
      myBusinessRoot: config.baseUrl,
      performanceRoot: config.baseUrl,
      getBearerToken: async () => config.apiToken,
    });
  }
}
