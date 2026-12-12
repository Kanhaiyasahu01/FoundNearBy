import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { PromoView } from "@/components/promo/promo-view";

export const metadata: Metadata = { title: "Poster and video — FoundNearBy" };

export default function PromoPage({ params }: { params: Promise<{ promoId: string }> }) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <PromoView params={params} />
    </Suspense>
  );
}
