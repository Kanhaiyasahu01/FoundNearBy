"use client";

import { RouteErrorFallback } from "@/components/errors/route-error-fallback";

/** Onboarding / connect flows — same recovery UI, home still reachable. */
export default function FocusedError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <RouteErrorFallback
      error={error}
      retry={retry}
      compact
      homeHref="/onboarding"
    />
  );
}
