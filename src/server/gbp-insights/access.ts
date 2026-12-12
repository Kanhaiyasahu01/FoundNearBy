import "server-only";

import { cache } from "react";
import { logExpectedFailure } from "@/lib/safe-log";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpAuthError, GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import type {
  GbpPerformanceMetricId,
  GbpPerformanceSnapshot,
} from "@/server/channels/gbp/types";

/** Owner-facing row for one performance metric. */
export type PerformanceMetricView = {
  metric: GbpPerformanceMetricId;
  label: string;
  total: number;
  /** The same metric over the 28 days before; null when that read failed or is not available. */
  previous: number | null;
};

/** Successful dashboard card snapshot. */
export type PerformanceInsightsOk = {
  status: "ok";
  isTestData: boolean;
  providerLabel: string;
  /** Inclusive range label, e.g. "Last 28 days". */
  rangeLabel: string;
  metrics: readonly PerformanceMetricView[];
};

/**
 * Soft outcomes for the Listing activity card. Expected channel failures are
 * return values (never thrown into a route error boundary).
 */
export type PerformanceInsightsResult =
  | PerformanceInsightsOk
  | {
      status: "unavailable";
      /** Calm empty copy when Google is not linked / capability off. */
      message: string;
    }
  | {
      status: "failed";
      /** Owner-safe reason; no stack or provider payloads. */
      message: string;
    };

const METRIC_LABEL: Record<GbpPerformanceMetricId, string> = {
  CALL_CLICKS: "Calls",
  WEBSITE_CLICKS: "Website clicks",
  BUSINESS_DIRECTION_REQUESTS: "Direction requests",
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: "Search (mobile)",
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: "Search (desktop)",
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: "Maps (mobile)",
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: "Maps (desktop)",
};

/** Calendar date parts in UTC for the Performance API. */
function utcParts(date: Date): { year: number; month: number; day: number } {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/**
 * Last 28 full UTC days ending yesterday (Google often lags the current day).
 * Pure helper so tests can assert the window without calling the network.
 */
export function defaultPerformanceRange(
  now = new Date(),
  /** How many full days: 28 for Home and the score, 7 for "Last 7 days" in Reports. */
  days = 28
): {
  startDate: { year: number; month: number; day: number };
  endDate: { year: number; month: number; day: number };
} {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)
  );
  const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  return { startDate: utcParts(start), endDate: utcParts(end) };
}

/**
 * The days right before `range` (same length), for "compared with the previous 28 days" (or 7). The length is
 * read from the range itself. Pure so the dates are unit-tested.
 */
export function previousPerformanceRange(range: {
  startDate: { year: number; month: number; day: number };
  endDate: { year: number; month: number; day: number };
}): { startDate: { year: number; month: number; day: number }; endDate: { year: number; month: number; day: number } } {
  const dayMs = 24 * 60 * 60 * 1000;
  const start = Date.UTC(range.startDate.year, range.startDate.month - 1, range.startDate.day);
  const last = Date.UTC(range.endDate.year, range.endDate.month - 1, range.endDate.day);
  const length = Math.round((last - start) / dayMs) + 1;
  const end = new Date(start - dayMs);
  const previousStart = new Date(end.getTime() - (length - 1) * dayMs);
  return { startDate: utcParts(previousStart), endDate: utcParts(end) };
}

function toOk(
  snapshot: GbpPerformanceSnapshot,
  previous: GbpPerformanceSnapshot | null,
  isTestData: boolean,
  providerLabel: string,
  days: number
): PerformanceInsightsOk {
  const before = new Map((previous?.metrics ?? []).map((row) => [row.metric, row.total]));
  return {
    status: "ok",
    isTestData,
    providerLabel,
    rangeLabel: `Last ${days} days`,
    metrics: snapshot.metrics.map((row) => ({
      metric: row.metric,
      label: METRIC_LABEL[row.metric],
      total: row.total,
      previous: previous ? (before.get(row.metric) ?? 0) : null,
    })),
  };
}

/** Map provider failures to short owner copy (never raw API text). */
export function performanceFailureMessage(error: unknown): string {
  if (error instanceof GbpAuthError) {
    return "Google access expired or was denied. Reconnect Google from Account, then refresh.";
  }
  if (error instanceof GbpError) {
    return "Google couldn't load business activity right now. Try again in a bit.";
  }
  return "Couldn't load business activity right now. Try again in a bit.";
}

/**
 * Load GBP performance for the workspace's linked listing. One provider call
 * after authz. Soft-fails as `{ status: "failed" | "unavailable" }` so the
 * dashboard card stays honest without a red Console Error overlay.
 */
export const loadPerformanceInsights = cache(
  async (businessId: string, days: number = 28): Promise<PerformanceInsightsResult> => {
    const target = await loadGbpTarget(businessId);
    if (!target) {
      return {
        status: "unavailable",
        message:
          "Clicks and views show up here after your Google profile is connected.",
      };
    }

    // An unverified listing: Google refuses performance data for it (a `GbpAuthError` on every
    // load), and FoundNearBy pauses Google features until it is verified.
    const access = await googleAccess(businessId);
    if (!access.allowed) {
      return {
        status: "unavailable",
        message: "Clicks and views show up here once your Google profile is verified.",
      };
    }

    const ready = await resolveGbpRead(target.organizationId, target.externalRef);
    if ("unavailable" in ready) {
      return {
        status: "unavailable",
        message:
          "Clicks and views show up here after your Google profile is connected.",
      };
    }
    if (ready.provider.capabilities().performance !== "supported") {
      return {
        status: "unavailable",
        message: "Business activity is not available for this Google connection.",
      };
    }

    const range = defaultPerformanceRange(new Date(), days);
    try {
      const owner = { organizationId: target.organizationId };
      // Two reads in parallel: the last 28 days, and the 28 before for the comparison. The
      // comparison is optional: if it fails the numbers still show, just without a change.
      const [snapshot, previous] = await Promise.all([
        ready.provider.getPerformance(owner, ready.resourceName, range),
        ready.provider
          .getPerformance(owner, ready.resourceName, previousPerformanceRange(range))
          .catch(() => null),
      ]);
      return toOk(
        snapshot,
        previous,
        ready.provider.isSandbox,
        ready.provider.displayName,
        days
      );
    } catch (error) {
      // Expected soft-fail: warn only (console.error trips the Next overlay).
      logExpectedFailure("gbp performance read failed", error);
      return {
        status: "failed",
        message: performanceFailureMessage(error),
      };
    }
  }
);
