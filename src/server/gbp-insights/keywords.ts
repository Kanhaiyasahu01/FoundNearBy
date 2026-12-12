import "server-only";

import { cache } from "react";
import { logExpectedFailure } from "@/lib/safe-log";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpAuthError, GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import {
  defaultKeywordRange,
  keywordRangeLabel,
  topKeywords,
  type KeywordRow,
} from "@/server/gbp-insights/keywords-model";

/** What the search-keywords card shows: rows, or a calm reason there are none. */
export type SearchKeywordsResult =
  | { status: "ok"; rangeLabel: string; rows: readonly KeywordRow[] }
  | { status: "empty"; rangeLabel: string }
  | { status: "unavailable"; message: string }
  | { status: "failed"; message: string };

function failureMessage(error: unknown): string {
  if (error instanceof GbpAuthError) {
    return "Google access expired or was denied. Reconnect Google from Account, then refresh.";
  }
  if (error instanceof GbpError) {
    return "Google couldn't load search phrases right now. Try again in a bit.";
  }
  return "Couldn't load search phrases right now. Try again in a bit.";
}

/**
 * The phrases people searched to find the business, read live from Google for the last three complete
 * months. Nothing is stored (Google's 30-day content rule). Soft-fails as a return value so the Reports
 * page never shows an error overlay; an unverified or unlinked listing gets a calm explanation.
 */
export const loadSearchKeywords = cache(
  async (businessId: string): Promise<SearchKeywordsResult> => {
    const target = await loadGbpTarget(businessId);
    if (!target) {
      return { status: "unavailable", message: "Search phrases show up here after your Google profile is connected." };
    }
    const access = await googleAccess(businessId);
    if (!access.allowed) {
      return { status: "unavailable", message: "Search phrases show up here once your Google profile is verified." };
    }
    const ready = await resolveGbpRead(target.organizationId, target.externalRef);
    if ("unavailable" in ready) {
      return { status: "unavailable", message: "Search phrases show up here after your Google profile is connected." };
    }
    if (ready.provider.capabilities().performance !== "supported") {
      return { status: "unavailable", message: "Search phrases are not available for this Google connection." };
    }

    const range = defaultKeywordRange();
    const rangeLabel = keywordRangeLabel(range);
    try {
      const result = await ready.provider.getSearchKeywords(
        { organizationId: target.organizationId },
        ready.resourceName,
        range
      );
      const rows = topKeywords(result.keywords);
      return rows.length > 0 ? { status: "ok", rangeLabel, rows } : { status: "empty", rangeLabel };
    } catch (error) {
      logExpectedFailure("gbp search keywords read failed", error);
      return { status: "failed", message: failureMessage(error) };
    }
  }
);
