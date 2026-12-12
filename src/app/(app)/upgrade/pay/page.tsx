import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { PayView } from "@/components/billing/pay-view";

export const metadata: Metadata = { title: "Payment — FoundNearBy" };

type PayPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function PayPage({ searchParams }: PayPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <PayView searchParams={searchParams} />
    </Suspense>
  );
}
