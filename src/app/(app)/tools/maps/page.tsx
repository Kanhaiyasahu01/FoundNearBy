import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { MapsRankingView } from "@/components/local-intel/maps-ranking-view";

export const metadata: Metadata = { title: "Maps ranking — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsMapsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <MapsRankingView searchParams={searchParams} />
    </Suspense>
  );
}
