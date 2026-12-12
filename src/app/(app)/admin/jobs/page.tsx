import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { JobsView } from "@/components/admin/jobs-view";

export const metadata: Metadata = { title: "Background jobs — FoundNearBy" };

export default function AdminJobsPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <JobsView />
    </Suspense>
  );
}
