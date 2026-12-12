import "server-only";

import { prisma } from "@/lib/prisma";
import { logExpectedFailure } from "@/lib/safe-log";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpError } from "@/server/channels/gbp/errors";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import type { GbpPerformanceMetricId, GbpPerformanceSnapshot } from "@/server/channels/gbp/types";
import { topKeywords } from "@/server/gbp-insights/keywords-model";
import { GOOGLE_LISTINGS_URL } from "@/server/optimization/home-model";
import { scoreChange } from "@/server/optimization/rules";
import { loadStoredScan } from "@/server/optimization/scan";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { reviewRequestAppOrigin } from "@/server/reputation/url-helpers";
import type {
  UpdateDone,
  UpdateInput,
  UpdateKind,
  UpdatePerformance,
  UpdateReviews,
  UpdateScore,
} from "@/server/updates/model";
import { monthlyWindow, monthlyWindowFor, weeklyWindow, type UpdateWindow } from "@/server/updates/windows";

/** A period's update inputs plus the period itself (the caller needs its key). */
export type LoadedUpdate = { input: UpdateInput; window: UpdateWindow; timeZone: string };

function metric(snapshot: GbpPerformanceSnapshot | null, id: GbpPerformanceMetricId): number | null {
  return snapshot ? (snapshot.metrics.find((m) => m.metric === id)?.total ?? 0) : null;
}

/** Google's numbers for the period and the one before. Null when Google has not shared them (never zeros). */
async function loadPerformance(
  businessId: string,
  window: UpdateWindow
): Promise<UpdatePerformance> {
  const target = await loadGbpTarget(businessId);
  if (!target) return null;
  const ready = await resolveGbpRead(target.organizationId, target.externalRef);
  if ("unavailable" in ready || ready.provider.capabilities().performance !== "supported") return null;
  const owner = { organizationId: target.organizationId };
  try {
    const [current, previous] = await Promise.all([
      ready.provider.getPerformance(owner, ready.resourceName, { startDate: window.firstDay, endDate: window.lastDay }),
      ready.provider
        .getPerformance(owner, ready.resourceName, { startDate: window.previousFirstDay, endDate: window.previousLastDay })
        .catch(() => null),
    ]);
    const one = (id: GbpPerformanceMetricId) => ({ value: metric(current, id) ?? 0, previous: metric(previous, id) });
    return {
      calls: one("CALL_CLICKS"),
      directions: one("BUSINESS_DIRECTION_REQUESTS"),
      websiteClicks: one("WEBSITE_CLICKS"),
    };
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    logExpectedFailure("owner update performance read failed", error);
    return null;
  }
}

/** The month's search phrases, read live from Google (never stored); null when none or unreachable. */
async function loadMonthPhrases(businessId: string, window: UpdateWindow) {
  const target = await loadGbpTarget(businessId);
  if (!target) return null;
  const ready = await resolveGbpRead(target.organizationId, target.externalRef);
  if ("unavailable" in ready || ready.provider.capabilities().performance !== "supported") return null;
  try {
    const month = { year: window.firstDay.year, month: window.firstDay.month };
    const result = await ready.provider.getSearchKeywords(
      { organizationId: target.organizationId },
      ready.resourceName,
      { startMonth: month, endMonth: month }
    );
    const rows = topKeywords(result.keywords, 5);
    return rows.length > 0 ? rows.map((row) => ({ keyword: row.keyword, label: row.label })) : null;
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    logExpectedFailure("owner update search phrases read failed", error);
    return null;
  }
}

async function loadDone(businessId: string, window: UpdateWindow): Promise<UpdateDone> {
  // Work counts in the period it was SENT, not the period it was drafted.
  const groups = await prisma.action.groupBy({
    by: ["type"],
    where: {
      businessId,
      status: { in: ["SUBMITTED", "VERIFIED"] },
      submittedAt: { gte: window.start, lt: window.end },
    },
    _count: { _all: true },
  });
  const count = (type: string) => groups.find((g) => g.type === type)?._count._all ?? 0;
  return {
    replies: count("GBP_REVIEW_REPLY"),
    posts: count("GBP_LOCAL_POST"),
    photos: count("GBP_MEDIA_CREATE"),
    profile: count("GBP_PROFILE_UPDATE") + count("GBP_PLACE_ACTION_LINK"),
  };
}

async function loadReviews(businessId: string, window: UpdateWindow): Promise<UpdateReviews> {
  const [everSynced, inPeriod, before, unreplied, lowUnreplied] = await Promise.all([
    prisma.review.count({ where: { businessId } }),
    prisma.review.aggregate({
      where: { businessId, reviewedAt: { gte: window.start, lt: window.end } },
      _count: { _all: true },
      _avg: { starRating: true },
    }),
    prisma.review.aggregate({
      where: { businessId, reviewedAt: { gte: window.previousStart, lt: window.start }, starRating: { not: null } },
      _avg: { starRating: true },
    }),
    prisma.review.count({ where: { businessId, replyComment: null } }),
    prisma.review.count({ where: { businessId, replyComment: null, starRating: { lte: 3, not: null } } }),
  ]);
  // Nothing has ever been synced: say nothing about reviews rather than "no new reviews".
  if (everSynced === 0) return null;
  return {
    newCount: inPeriod._count._all,
    average: inPeriod._avg.starRating,
    previousAverage: before._avg.starRating,
    unreplied,
    lowUnreplied,
  };
}

async function loadScore(businessId: string, now: Date): Promise<UpdateScore> {
  const scan = await loadStoredScan(businessId);
  if (!scan || scan.score === null || scan.score === undefined) return null;
  return { value: scan.score, change: scoreChange(scan.history ?? [], now)?.delta ?? null };
}

/**
 * Gather everything one owner update is built from, for the last complete week or month in the business's
 * own time zone. Reads only this business; every Google read soft-fails to "not shared yet". An unverified
 * listing skips the Google reads entirely (the update then explains how to verify). Null when the
 * business does not exist.
 */
export async function loadUpdateInput(
  businessId: string,
  kind: UpdateKind,
  now: Date = new Date(),
  /** A named complete month (`month` is 1 to 12) to report instead of the last one. Monthly reports only; a past report in the app. */
  month?: { year: number; month: number }
): Promise<LoadedUpdate | null> {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { name: true } });
  if (!business) return null;

  const { config } = await loadPostAutopilot(businessId);
  const timeZone = config.timeZone;
  const window =
    kind === "weekly"
      ? weeklyWindow(now, timeZone)
      : month
        ? monthlyWindowFor(month.year, month.month, timeZone)
        : monthlyWindow(now, timeZone);
  const gate = await readListingVerificationGate(businessId);
  const listingVerified = !gate.blocked;
  const origin = reviewRequestAppOrigin();

  const [done, waitingForOwner, reviews, score, performance, phrases] = await Promise.all([
    loadDone(businessId, window),
    prisma.action.count({ where: { businessId, status: "AWAITING_APPROVAL" } }),
    loadReviews(businessId, window),
    loadScore(businessId, now),
    listingVerified ? loadPerformance(businessId, window) : Promise.resolve(null),
    listingVerified && kind === "monthly" ? loadMonthPhrases(businessId, window) : Promise.resolve(null),
  ]);

  return {
    window,
    timeZone,
    input: {
      kind,
      businessName: business.name,
      periodLabel: window.label,
      listingVerified,
      done,
      waitingForOwner,
      performance,
      reviews,
      score,
      phrases,
      urls: { open: `${origin}/actions`, reports: `${origin}/tools/reports`, verify: GOOGLE_LISTINGS_URL },
    },
  };
}
