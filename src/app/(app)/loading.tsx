import { ContentSkeleton } from "@/components/app/app-shell";

/**
 * Instant content-only placeholder while the next tab's RSC payload streams.
 * The (app) layout keeps the sidebar / top bar / bottom tabs mounted.
 */
export default function AppLoading() {
  return <ContentSkeleton />;
}
