import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ReadyView } from "@/components/ready/ready-view";

export const metadata: Metadata = { title: "Ready for your OK — FoundNearBy" };

/** Everything FoundNearBy prepared that waits for the owner, and the end of the review queue. */
export default function ToolsReadyPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ReadyView />
    </Suspense>
  );
}
