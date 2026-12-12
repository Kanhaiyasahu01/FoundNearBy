import { GOOGLE_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import type { DemoState } from "@/server/channels/gbp/demo/state";
import { GbpApiError } from "@/server/channels/gbp/errors";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type {
  GbpAttributeMeta,
  GbpAttributePatch,
  GbpCategory,
  GbpLocalPost,
  GbpLocalPostCreate,
  GbpLocationPatch,
  GbpMediaCreate,
  GbpMediaItem,
  GbpOwnerContext,
  GbpPerformanceRange,
  GbpPlaceActionLink,
  GbpPlaceActionLinkCreate,
  GbpPlaceActionType,
  GbpMonthlyRange,
  GbpProviderId,
} from "@/server/channels/gbp/types";

/** Where demo listings live. The app uses the database; tests use memory. */
export interface DemoStateStore {
  load(organizationId: string): Promise<DemoState | null>;
  save(organizationId: string, state: DemoState): Promise<void>;
}

const CATEGORIES: readonly GbpCategory[] = [
  { id: "categories/gcid:dentist", displayName: "Dentist" },
  { id: "categories/gcid:cosmetic_dentist", displayName: "Cosmetic dentist" },
  { id: "categories/gcid:pediatric_dentist", displayName: "Pediatric dentist" },
  { id: "categories/gcid:orthodontist", displayName: "Orthodontist" },
  { id: "categories/gcid:dental_clinic", displayName: "Dental clinic" },
  { id: "categories/gcid:emergency_dental_service", displayName: "Emergency dental service" },
];

const ATTRIBUTES: readonly GbpAttributeMeta[] = [
  ["wheelchair_accessible_entrance", "Wheelchair accessible entrance", "Accessibility"],
  ["has_restroom", "Restroom", "Amenities"],
  ["requires_appointments", "Appointment required", "Planning"],
  ["pay_upi", "UPI", "Payments"],
  ["pay_credit_card", "Credit cards", "Payments"],
].map(([id, displayName, groupDisplayName]) => ({
  id: `attributes/${id}`,
  valueType: "BOOL",
  displayName,
  groupDisplayName,
  repeatable: false,
  deprecated: false,
  options: [],
}));

const PLACE_TYPES = [
  { placeActionType: "APPOINTMENT" as GbpPlaceActionType, displayName: "Appointments" },
  { placeActionType: "ONLINE_APPOINTMENT" as GbpPlaceActionType, displayName: "Online appointments" },
];

/** A repeatable daily number, so charts look the same on every visit. */
function dailyValue(base: number, day: number): number {
  return base + ((day * 7) % 11) + Math.floor(day / 40);
}

/**
 * A stand-in for Google Business Profile for demo workspaces. It keeps each workspace's listing in the store,
 * so an approved change can be read back exactly as on Google, and it makes no network call of any kind.
 */
export class DemoGbpProvider implements GbpProvider {
  readonly displayName = "Sample Google profile";

  constructor(
    private readonly store: DemoStateStore,
    readonly id: GbpProviderId = "google",
    readonly isSandbox = false
  ) {}

  private async read(owner: GbpOwnerContext): Promise<DemoState> {
    const state = await this.store.load(owner.organizationId);
    if (!state) throw new GbpApiError("This sample workspace has expired. Sign in again.", 404);
    return state;
  }

  private async change<T>(owner: GbpOwnerContext, apply: (state: DemoState) => T): Promise<T> {
    const state = await this.read(owner);
    const result = apply(state);
    await this.store.save(owner.organizationId, state);
    return result;
  }

  isConfigured() {
    return true;
  }

  capabilities() {
    return GOOGLE_CAPABILITIES;
  }

  async beginConnect() {
    return { kind: "ready" as const };
  }

  async completeConnect() {}

  async grantStatus() {
    return "managed" as const;
  }

  async disconnect() {}

  async listLocations(owner: GbpOwnerContext) {
    return [(await this.read(owner)).location];
  }

  async getVerificationState() {
    return { kind: "verified" as const, hasBusinessAuthority: true };
  }

  async updateLocation(owner: GbpOwnerContext, _resourceName: string, patch: GbpLocationPatch) {
    await this.change(owner, ({ location }) => {
      if (patch.description !== undefined) location.description = patch.description;
      if (patch.websiteUri !== undefined) location.websiteUri = patch.websiteUri;
      if (patch.primaryPhone !== undefined) location.primaryPhone = patch.primaryPhone;
      if (patch.regularHours !== undefined) location.regularHours = patch.regularHours;
      if (patch.categories) {
        const byId = (id: string) => CATEGORIES.find((c) => c.id === id) ?? { id, displayName: id };
        location.categories = { primary: byId(patch.categories.primaryId), additional: patch.categories.additionalIds.map(byId) };
      }
      if (patch.addServices) {
        location.serviceNames = [...new Set([...location.serviceNames, ...patch.addServices.map((s) => s.name)])];
      }
    });
  }

  async searchCategories(_owner: GbpOwnerContext, query: string) {
    return CATEGORIES.filter((c) => c.displayName.toLowerCase().includes(query.trim().toLowerCase()));
  }

  async listReviews(owner: GbpOwnerContext) {
    return (await this.read(owner)).reviews;
  }

  private async setReply(owner: GbpOwnerContext, reviewName: string, comment: string | null) {
    await this.change(owner, (state) => {
      const review = state.reviews.find((r) => r.name === reviewName);
      if (!review) throw new GbpApiError("Review not found", 404);
      review.replyComment = comment;
      review.replyUpdateTime = comment === null ? null : new Date().toISOString();
    });
  }

  async replyToReview(owner: GbpOwnerContext, reviewName: string, comment: string) {
    await this.setReply(owner, reviewName, comment);
  }

  async deleteReviewReply(owner: GbpOwnerContext, reviewName: string) {
    await this.setReply(owner, reviewName, null);
  }

  async getPerformance(owner: GbpOwnerContext, locationResourceName: string, range: GbpPerformanceRange) {
    await this.read(owner);
    const dayNumber = (d: GbpPerformanceRange["startDate"]) => Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);
    const bases = {
      CALL_CLICKS: 2,
      WEBSITE_CLICKS: 1,
      BUSINESS_DIRECTION_REQUESTS: 3,
      BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 24,
      BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 6,
      BUSINESS_IMPRESSIONS_MOBILE_MAPS: 18,
      BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 4,
    } as const;
    const metrics = (Object.keys(bases) as (keyof typeof bases)[]).map((metric) => {
      let total = 0;
      for (let day = dayNumber(range.startDate); day <= dayNumber(range.endDate); day += 1) total += dailyValue(bases[metric], day % 365);
      return { metric, total };
    });
    return { locationResourceName, range, metrics };
  }

  async getSearchKeywords(owner: GbpOwnerContext, locationResourceName: string, range: GbpMonthlyRange) {
    await this.read(owner);
    const counts: [string, number][] = [["dentist near me", 412], ["root canal pune", 137], ["dentist baner", 98], ["teeth whitening near me", 61]];
    return {
      locationResourceName,
      range,
      keywords: [
        ...counts.map(([keyword, count]) => ({ keyword, count, belowThreshold: null })),
        { keyword: "kids dentist baner", count: null, belowThreshold: 15 },
      ],
    };
  }

  async listPlaceActionTypes() {
    return PLACE_TYPES;
  }

  async listPlaceActionLinks(owner: GbpOwnerContext) {
    return (await this.read(owner)).placeLinks;
  }

  async createPlaceActionLink(owner: GbpOwnerContext, locationResourceName: string, link: GbpPlaceActionLinkCreate) {
    return this.change(owner, (state) => {
      const created: GbpPlaceActionLink = {
        ...link,
        name: `${locationResourceName}/placeActionLinks/${++state.sequence}`,
        isEditable: true,
        providerType: "MERCHANT",
      };
      state.placeLinks.push(created);
      return created;
    });
  }

  async createLocalPost(owner: GbpOwnerContext, locationResourceName: string, post: GbpLocalPostCreate) {
    return this.change(owner, (state) => {
      const now = new Date().toISOString();
      const created: GbpLocalPost = {
        name: `accounts/demo/${locationResourceName}/localPosts/${++state.sequence}`,
        summary: post.summary.trim(),
        topicType: post.topicType ?? "STANDARD",
        callToActionUrl: post.callToActionUrl ?? null,
        callToActionType: post.callToActionType ?? (post.callToActionUrl ? "LEARN_MORE" : null),
        imageUrl: post.imageUrl ?? null,
        event: post.event ?? null,
        offer: post.offer ?? null,
        createTime: now,
        updateTime: now,
        state: "LIVE",
      };
      state.posts.unshift(created);
      return created;
    });
  }

  async getLocalPost(owner: GbpOwnerContext, postName: string) {
    return (await this.read(owner)).posts.find((p) => p.name === postName) ?? null;
  }

  async listLocalPosts(owner: GbpOwnerContext) {
    return (await this.read(owner)).posts;
  }

  async createMedia(owner: GbpOwnerContext, locationResourceName: string, media: GbpMediaCreate) {
    const url = media.sourceUrl ?? `data:${media.contentType};base64,${Buffer.from(media.bytes).toString("base64")}`;
    if (url.length > 2_000_000) throw new GbpApiError("Demo photos must be under 1.5 MB.", 400);
    return this.change(owner, (state) => {
      const item: GbpMediaItem = {
        name: `accounts/demo/${locationResourceName}/media/${++state.sequence}`,
        mediaFormat: "PHOTO",
        sourceUrl: url,
        googleUrl: url,
        thumbnailUrl: url,
        description: media.description ?? null,
        createTime: new Date().toISOString(),
        category: media.category ?? "ADDITIONAL",
        hasAttribution: false,
      };
      state.media.unshift(item);
      return item;
    });
  }

  async getMedia(owner: GbpOwnerContext, mediaName: string) {
    return (await this.read(owner)).media.find((m) => m.name === mediaName) ?? null;
  }

  async listMedia(owner: GbpOwnerContext) {
    const items = (await this.read(owner)).media;
    return { items, total: items.length };
  }

  async deleteMedia(owner: GbpOwnerContext, mediaName: string) {
    await this.change(owner, (state) => {
      state.media = state.media.filter((m) => m.name !== mediaName);
    });
  }

  async getAttributes(owner: GbpOwnerContext) {
    return (await this.read(owner)).attributes;
  }

  async listAttributeMetadata() {
    return ATTRIBUTES;
  }

  async updateAttributes(owner: GbpOwnerContext, _locationResourceName: string, patch: GbpAttributePatch) {
    await this.change(owner, (state) => {
      const replaced = new Set([...patch.unset, ...patch.set.map((a) => a.id)]);
      state.attributes = [...state.attributes.filter((a) => !replaced.has(a.id)), ...patch.set];
    });
  }
}
