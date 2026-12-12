"use client";

import { RouteErrorFallback } from "@/components/errors/route-error-fallback";

/**
 * Signed-in shell keeps the tab bar / sidebar; only the page leaf is replaced.
 */
export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <RouteErrorFallback error={error} retry={retry} compact />;
}
