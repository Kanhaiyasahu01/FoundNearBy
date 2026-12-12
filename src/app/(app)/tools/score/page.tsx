import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ScoreView } from "@/components/score/score-view";

export const metadata: Metadata = { title: "Local Visibility Score — FoundNearBy" };

/** The full score: every fix with its points, what already passes, what is not checked yet. */
export default function ToolsScorePage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ScoreView />
    </Suspense>
  );
}
