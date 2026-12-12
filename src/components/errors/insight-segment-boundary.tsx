"use client";

import { ChartNoAxesCombinedIcon, RefreshCwIcon } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import { useEffect } from "react";
import { InsightCard } from "@/components/dashboard/insight-card";
import { logUnexpectedFailure } from "@/lib/safe-log";

type InsightSegmentProps = {
  /** Shown in the fallback card title. */
  title?: string;
};

function InsightSegmentErrorUi({
  title,
  error,
  retry,
}: {
  title: string;
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    logUnexpectedFailure("insight.segment", error);
  }, [error]);

  return (
    <InsightCard
      icon={ChartNoAxesCombinedIcon}
      title={title}
      caption="Temporarily unavailable"
    >
      <p className="text-sm text-brand-muted">
        Couldn&apos;t load this insight. Your other Home cards are fine.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-3 inline-flex h-11 min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-paper px-4 text-sm font-semibold text-ink transition active:scale-[0.98]"
      >
        <RefreshCwIcon className="size-4" aria-hidden />
        Try again
      </button>
    </InsightCard>
  );
}

/**
 * Leaf error boundary for Suspense insight cards. Isolates one tile so a
 * throw in Listing activity cannot blank the whole Home dashboard.
 */
function InsightSegmentFallback(
  props: InsightSegmentProps,
  { error, retry }: ErrorInfo
) {
  return (
    <InsightSegmentErrorUi
      title={props.title ?? "Business activity"}
      error={error}
      retry={retry}
    />
  );
}

/** Wrap a Suspense leaf (e.g. PerformanceCard) so its failures stay local. */
export const InsightSegmentBoundary = catchError(InsightSegmentFallback);
