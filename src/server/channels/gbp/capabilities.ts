import type { GbpCapabilities } from "@/server/channels/gbp/types";

/**
 * Hosted GBP Sandbox coverage + FoundNearBy in-process mocks for gaps:
 * Sandbox API still lacks posts/media (501), so those routes use FoundNearBy
 * mock stores (`local/posts-store`, `local/media-store`) while `isSandbox`
 * stays true. Flip to real Sandbox/Google hosts by env only when APIs land —
 * product code never branches on provider id.
 */
export const SANDBOX_CAPABILITIES: GbpCapabilities = {
  readProfile: "supported",
  writeProfile: "supported",
  reviews: "supported",
  reviewReplies: "supported",
  performance: "supported",
  posts: "supported",
  postMedia: "supported",
  postEvents: "supported",
  media: "supported",
  // The hosted sandbox's category endpoints are unverified; say so rather than guess.
  categories: "unsupported",
  // Service-list endpoints on the hosted sandbox are unverified; say so rather than guess.
  services: "unsupported",
  // Attribute endpoints on the hosted sandbox are unverified too.
  attributes: "unsupported",
  // Place Actions is a separate Google API the sandbox does not serve.
  placeActions: "unsupported",
};

/**
 * Offline replica: profile read via in-process REST, plus FoundNearBy mock
 * stores for posts/media so the full owner spine works without a network.
 */
export const LOCAL_CAPABILITIES: GbpCapabilities = {
  readProfile: "supported",
  writeProfile: "unsupported",
  reviews: "unsupported",
  reviewReplies: "unsupported",
  performance: "unsupported",
  posts: "supported",
  postMedia: "supported",
  postEvents: "supported",
  media: "supported",
  // Real-Google features: the local replica does not fake them.
  categories: "unsupported",
  services: "unsupported",
  attributes: "unsupported",
  placeActions: "unsupported",
};

/** Real Google Business Profile supports every area; access is gated per project. */
export const GOOGLE_CAPABILITIES: GbpCapabilities = {
  readProfile: "supported",
  writeProfile: "supported",
  reviews: "supported",
  reviewReplies: "supported",
  performance: "supported",
  posts: "supported",
  postMedia: "supported",
  postEvents: "supported",
  media: "supported",  categories: "supported",
  services: "supported",
  attributes: "supported",
  placeActions: "supported",
};
