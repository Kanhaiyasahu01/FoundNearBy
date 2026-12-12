import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ReportsView } from "@/components/reports/reports-view";

export const metadata: Metadata = { title: "Reports — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsReportsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ReportsView searchParams={searchParams} />
    </Suspense>
  );
}
