import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { BusinessView } from "@/components/business/business-view";

export const metadata: Metadata = {
  title: "Business profile — Tools — FoundNearBy",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsBusinessPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <BusinessView searchParams={searchParams} />
    </Suspense>
  );
}
