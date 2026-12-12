import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ActivityView } from "@/components/activity/activity-view";

export const metadata: Metadata = { title: "Activity — FoundNearBy" };

export default function ActivityPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ActivityView />
    </Suspense>
  );
}
