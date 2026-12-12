import "server-only";

import { LOCAL_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import {
  createLocalReplicaFetch,
  LOCAL_REPLICA_ORIGIN,
  LOCAL_REPLICA_TOKEN,
} from "@/server/channels/gbp/local/replica";
import { GbpUnsupportedError } from "@/server/channels/gbp/errors";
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
import type {
  GbpAttributeMeta,
  GbpAttributePatch,
  GbpAttributeValue,
  GbpCallbackInput,
  GbpCapabilities,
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
  GbpReview,
  GbpSearchKeywords,
  GbpVerificationState,
} from "@/server/channels/gbp/types";
import { createGbpRestClient } from "@/server/channels/gbp/wire/client";

/**
 * Offline GBP adapter backed by the in-process replica. It needs no account,
 * token or network, so onboarding's "Import from Google" path can be built,
 * demoed and tested end to end today. It goes through the same REST client as
 * the sandbox and real Google, so switching `GBP_PROVIDER` changes data, not
 * code paths. Everything it returns is labelled test data in the UI and is
 * never counted as evidence of a real Google profile.
 */
export class LocalGbpProvider implements GbpProvider {
  readonly id = "local" as const;
  readonly displayName = "Local test data";
  readonly isSandbox = true;

  isConfigured(): boolean {
    return true;
  }

  capabilities(): GbpCapabilities {
    return LOCAL_CAPABILITIES;
  }

  async beginConnect(_owner: GbpOwnerContext): Promise<GbpConnectStart> {
    return { kind: "ready" };
  }

  async completeConnect(
    _owner: GbpOwnerContext,
    _input: GbpCallbackInput
  ): Promise<void> {
    throw new GbpUnsupportedError("The local replica has no consent screen");
  }

  async grantStatus(_owner: GbpOwnerContext): Promise<GbpGrantStatus> {
    return "managed";
  }

  async disconnect(_owner: GbpOwnerContext): Promise<void> {
    throw new GbpUnsupportedError("The local replica has no owner grant to disconnect");
  }

  async listLocations(
    _owner: GbpOwnerContext
  ): Promise<readonly GbpLocation[]> {
    return createGbpRestClient({
      accountManagementRoot: LOCAL_REPLICA_ORIGIN,
      businessInformationRoot: LOCAL_REPLICA_ORIGIN,
      myBusinessRoot: LOCAL_REPLICA_ORIGIN,
      performanceRoot: LOCAL_REPLICA_ORIGIN,
      getBearerToken: async () => LOCAL_REPLICA_TOKEN,
      fetchImpl: createLocalReplicaFetch(),
    }).listLocations();
  }

  async getVerificationState(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpVerificationState> {
    // The local replica invents its listings, so it never says anything about verification.
    return { kind: "unknown", hasBusinessAuthority: null };
  }

  async searchCategories(
    _owner: GbpOwnerContext,
    _query: string,
    _options?: { regionCode?: string; languageCode?: string }
  ): Promise<readonly GbpCategory[]> {
    // Categories, services and attributes are real-Google features: the local replica
    // does not pretend to serve them (see LOCAL_CAPABILITIES).
    throw new GbpUnsupportedError("The local replica has no category list");
  }

  async updateLocation(
    _owner: GbpOwnerContext,
    _resourceName: string,
    _patch: GbpLocationPatch
  ): Promise<void> {
    // The per-call replica keeps no state, so a write could never be read back.
    // Answering honestly beats a fake success (see LOCAL_CAPABILITIES).
    throw new GbpUnsupportedError("The local replica is read-only");
  }

  async listReviews(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<readonly GbpReview[]> {
    throw new GbpUnsupportedError("The local replica does not serve reviews yet");
  }

  async replyToReview(
    _owner: GbpOwnerContext,
    _reviewName: string,
    _comment: string
  ): Promise<void> {
    throw new GbpUnsupportedError("The local replica cannot reply to reviews");
  }

  async deleteReviewReply(
    _owner: GbpOwnerContext,
    _reviewName: string
  ): Promise<void> {
    throw new GbpUnsupportedError(
      "The local replica cannot delete review replies"
    );
  }

  async getPerformance(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _range: GbpPerformanceRange
  ): Promise<GbpPerformanceSnapshot> {
    throw new GbpUnsupportedError(
      "The local replica does not serve performance metrics"
    );
  }

  async listPlaceActionTypes(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpPlaceActionTypeOption[]> {
    throw new GbpUnsupportedError("The local replica does not serve booking or ordering links");
  }

  async listPlaceActionLinks(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<GbpPlaceActionLink[]> {
    throw new GbpUnsupportedError("The local replica does not serve booking or ordering links");
  }

  async createPlaceActionLink(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _link: GbpPlaceActionLinkCreate
  ): Promise<GbpPlaceActionLink> {
    throw new GbpUnsupportedError("The local replica does not serve booking or ordering links");
  }

  async getSearchKeywords(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _range: GbpMonthlyRange
  ): Promise<GbpSearchKeywords> {
    throw new GbpUnsupportedError("The local replica does not serve search keywords");
  }

  async createLocalPost(
    _owner: GbpOwnerContext,
    locationResourceName: string,
    post: GbpLocalPostCreate
  ): Promise<GbpLocalPost> {
    if (
      post.topicType &&
      post.topicType !== "STANDARD" &&
      LOCAL_CAPABILITIES.postEvents !== "supported"
    ) {
      throw new GbpUnsupportedError(
        "The local replica cannot create event or offer posts"
      );
    }
    if (post.imageUrl && LOCAL_CAPABILITIES.postMedia !== "supported") {
      throw new GbpUnsupportedError("The local replica cannot attach photos to posts");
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
      throw new GbpUnsupportedError("Media item not found in local store");
    }
  }

  async getAttributes(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<readonly GbpAttributeValue[]> {
    throw new GbpUnsupportedError("The local replica has no attributes");
  }

  async listAttributeMetadata(
    _owner: GbpOwnerContext,
    _locationResourceName: string
  ): Promise<readonly GbpAttributeMeta[]> {
    throw new GbpUnsupportedError("The local replica has no attribute list");
  }

  async updateAttributes(
    _owner: GbpOwnerContext,
    _locationResourceName: string,
    _patch: GbpAttributePatch
  ): Promise<void> {
    throw new GbpUnsupportedError("The local replica cannot update attributes");
  }
}
