import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ReviewsView } from "@/components/reviews/reviews-view";

export const metadata: Metadata = { title: "Reviews — FoundNearBy" };

export default function ReviewsPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ReviewsView />
    </Suspense>
  );
}
