import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ReviewRequestView } from "@/components/tools/review-request-view";

export const metadata: Metadata = { title: "Ask for reviews — FoundNearBy" };

export default function ToolsReviewsPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ReviewRequestView />
    </Suspense>
  );
}
