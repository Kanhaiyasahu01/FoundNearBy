import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { PromoListView } from "@/components/promo/promo-list-view";

export const metadata: Metadata = { title: "Posters and videos — FoundNearBy" };

type PromoListPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function PromoListPage({ searchParams }: PromoListPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <PromoListView searchParams={searchParams} />
    </Suspense>
  );
}
