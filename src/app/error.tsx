"use client";

import { RouteErrorFallback } from "@/components/errors/route-error-fallback";

/**
 * Root App Router error boundary for unexpected render failures below the
 * root layout. Expected channel soft-fails must not throw into here — model
 * them as return values (see ADR 0023).
 */
export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <RouteErrorFallback error={error} retry={retry} />;
}
