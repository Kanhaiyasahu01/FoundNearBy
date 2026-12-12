import "server-only";

import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { loadBusinessSnapshot } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import type { GbpLocation, GbpPerformanceSnapshot } from "@/server/channels/gbp/types";
import { defaultPerformanceRange, previousPerformanceRange } from "@/server/gbp-insights/access";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { sendsWithoutTap, STARS } from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import type { ScanInputs } from "@/server/optimization/rules";
import { readReviewStats } from "@/server/optimization/review-stats";

const DAY_MS = 86_400_000;
/** A photo time before this is Google's placeholder (the profile photo reports 1970). */
const REAL_PHOTO_AFTER = Date.UTC(2000, 0, 1);

/** Distinct open days of the week in Google's hours; null when no hours are shown. */
function openDaysOf(location: GbpLocation | null): number | null {
  const periods = location?.regularHours?.periods ?? [];
  if (periods.length === 0) return null;
  return new Set(periods.map((p) => p.openDay)).size;
}

/** Words that say what the business is, from its own category label. */
function categoryWordsOf(label: string): string[] {
  return label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2);
}

/** The newest valid ISO time in the list, or null. */
function newest(times: readonly (string | null)[]): Date | null {
  let best: Date | null = null;
  for (const time of times) {
    if (!time) continue;
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) continue;
    if (!best || date > best) best = date;
  }
  return best;
}

/** What the agent does on its own for this business, from the owner's saved settings. */
async function readAutomation(businessId: string): Promise<NonNullable<ScanInputs["automation"]>> {
  const [rules, autopilot] = await Promise.all([loadReviewReplyRules(businessId), loadPostAutopilot(businessId)]);
  return {
    autoReplyHighStars: STARS.some((star) => sendsWithoutTap(rules.stars[star], star)),
    autoPosts: autopilot.config.enabled,
  };
}

const CUSTOMER_ACTION_METRICS = ["CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS"] as const;

/** Calls + direction requests + website clicks in a snapshot. */
function customerActionsIn(snapshot: GbpPerformanceSnapshot): number {
  return snapshot.metrics.filter((m) => (CUSTOMER_ACTION_METRICS as readonly string[]).includes(m.metric)).reduce((sum, m) => sum + m.total, 0);
}

/**
 * Collect what the checklist needs for one business. Run it from the worker (never in a page
 * render): it reads the live Google listing and, for a VERIFIED listing only, its photos, posts
 * and attributes. Anything that could not be read is `null`, so that rule is not checked
 * rather than guessed. An unverified listing is read for its listing data only (the same
 * pause as every other Google feature, ADR 0032).
 */
export async function gatherScanInputs(businessId: string, now = new Date()): Promise<ScanInputs | null> {
  const business = await loadBusinessSnapshot(businessId);
  if (!business) return null;

  const gate = await readListingVerificationGate(businessId);
  const verification =
    gate.verification === "VERIFIED" ? "verified" : gate.verification === "UNVERIFIED" ? "unverified" : "unknown";

  let listing: GbpLocation | null = null;
  let attributeCount: number | null = null;
  let photos: ScanInputs["photos"] = null;
  let posts: ScanInputs["posts"] = null;
  let customerActions: ScanInputs["customerActions"] = null;

  const target = await loadGbpTarget(businessId);
  const ready = target ? await resolveGbpRead(target.organizationId, target.externalRef) : null;
  if (target && ready && !("unavailable" in ready)) {
    const owner = { organizationId: target.organizationId };
    const caps = ready.provider.capabilities();
    try {
      const locations = await ready.provider.listLocations(owner);
      listing = locations.find((l) => l.resourceName === ready.resourceName) ?? null;
    } catch (error) {
      if (!(error instanceof GbpError)) throw error;
    }

    if ((await googleAccess(businessId)).allowed) {
      if (caps.attributes === "supported") {
        attributeCount = await ready.provider.getAttributes(owner, ready.resourceName).then(
          (values) => values.length,
          (error: unknown) => {
            if (!(error instanceof GbpError)) throw error;
            return null;
          }
        );
      }
      if (caps.media === "supported") {
        photos = await ready.provider.listMedia(owner, ready.resourceName).then(
          (list) => ({
            total: list.total ?? list.items.length,
            newestOwnerAt: newest(
              list.items
                .filter((item) => !item.hasAttribution && new Date(item.createTime ?? 0).getTime() >= REAL_PHOTO_AFTER)
                .map((item) => item.createTime)
            ),
          }),
          (error: unknown) => {
            if (!(error instanceof GbpError)) throw error;
            return null;
          }
        );
      }
      if (caps.performance === "supported") {
        // The last 28 days and the 28 before: an outcome that follows Google's own numbers.
        const range = defaultPerformanceRange(now);
        customerActions = await Promise.all([
          ready.provider.getPerformance(owner, ready.resourceName, range),
          ready.provider.getPerformance(owner, ready.resourceName, previousPerformanceRange(range)),
        ]).then(
          ([current, previous]) => ({ current: customerActionsIn(current), previous: customerActionsIn(previous) }),
          (error: unknown) => {
            if (!(error instanceof GbpError)) throw error;
            return null;
          }
        );
      }
      if (caps.posts === "supported") {
        posts = await ready.provider.listLocalPosts(owner, ready.resourceName).then(
          (list) => {
            const live = list.filter((post) => post.state === "LIVE");
            const since = now.getTime() - 90 * DAY_MS;
            return {
              liveLast90: live.filter((post) => new Date(post.createTime ?? 0).getTime() >= since).length,
              newestAt: newest(live.map((post) => post.createTime)),
            };
          },
          (error: unknown) => {
            if (!(error instanceof GbpError)) throw error;
            return null;
          }
        );
      }
    }
  }

  // The live listing wins; the stored working copy (refreshed from Google) fills in when the
  // listing could not be read.
  const copy = business.location;
  const address = listing?.address ?? null;
  return {
    now,
    verification,
    businessType: business.type,
    phone: listing ? listing.primaryPhone : copy?.phone ?? null,
    website: listing ? listing.websiteUri : business.website,
    hasAddress: address ? address.lines.length > 0 || Boolean(address.locality) : Boolean(copy?.address),
    description: listing ? listing.description : business.description,
    categoryWords: categoryWordsOf(listing?.primaryCategory ?? business.category),
    locality: copy?.locality ?? copy?.city ?? null,
    hasPrimaryCategory: listing ? listing.categories.primary !== null : Boolean(business.category),
    additionalCategories: listing?.categories.additional.length ?? 0,
    serviceCount: listing ? listing.serviceNames.length : business.services.length,
    attributeCount,
    openDays: listing ? openDaysOf(listing) : copy?.regularHours ? new Set(copy.regularHours.periods.map((p) => p.openDay)).size : null,
    // What Google changed on the listing that the owner has not reviewed; null when it could not be read.
    googleSuggestions: listing
      ? { fields: [...listing.unreviewedGoogleUpdates], services: [...(listing.googleAddedServiceNames ?? [])] }
      : null,
    // What Google offers for the categories next to what the listing shows (names only).
    serviceMenu: listing ? { offered: [...listing.predefinedServiceNames], listed: [...listing.serviceNames] } : null,
    photos,
    posts,
    reviews: await readReviewStats(businessId, now),
    automation: await readAutomation(businessId),
    customerActions,
  };
}
