import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ToolsHubView } from "@/components/tools/tools-hub-view";

export const metadata: Metadata = { title: "Tools — FoundNearBy" };

/**
 * Tools hub: growth tools first (Reviews, posts, photos…), then agent work, analytics, the
 * workspace, and checks. Streams behind Suspense because it reads two counts for the badges.
 */
export default function ToolsPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ToolsHubView />
    </Suspense>
  );
}
