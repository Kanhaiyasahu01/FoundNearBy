"use client";

import { AlertTriangleIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { logUnexpectedFailure } from "@/lib/safe-log";

type RouteErrorFallbackProps = {
  error: unknown;
  /** Prefer `retry` — refreshes the segment and clears the boundary. */
  retry: () => void;
  /** Shorter copy for nested `(app)` / `(focused)` boundaries. */
  compact?: boolean;
  homeHref?: string;
};

/**
 * Shared owner-facing UI for App Router `error.tsx` boundaries. Never shows
 * stack traces or internal messages — only a calm recovery path.
 */
export function RouteErrorFallback({
  error,
  retry,
  compact = false,
  homeHref = "/dashboard",
}: RouteErrorFallbackProps) {
  useEffect(() => {
    logUnexpectedFailure("route.error", error);
  }, [error]);

  return (
    <div
      role="alert"
      className={
        compact
          ? "mx-auto flex w-full max-w-lg flex-col items-center px-4 py-16 text-center"
          : "mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center px-4 py-16 text-center"
      }
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-lime/40 text-accent-ink">
        <AlertTriangleIcon className="size-7" aria-hidden />
      </span>
      <h1 className="mt-5 font-display text-2xl font-semibold text-ink">
        Something went wrong
      </h1>
      <p className="mt-2 text-base text-brand-muted">
        That screen hit an unexpected error. Your data is safe — try again, or
        go home.
      </p>
      <div className="mt-8 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-7 text-sm font-semibold text-lime transition active:scale-[0.98]"
        >
          <RefreshCwIcon className="size-4" aria-hidden />
          Try again
        </button>
        <Link
          href={homeHref}
          className="inline-flex h-12 min-h-11 items-center justify-center rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98]"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
