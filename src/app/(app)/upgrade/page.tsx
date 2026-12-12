import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { UpgradeView } from "@/components/billing/upgrade-view";

export const metadata: Metadata = { title: "Your plan — FoundNearBy" };

type UpgradePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function UpgradePage({ searchParams }: UpgradePageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <UpgradeView searchParams={searchParams} />
    </Suspense>
  );
}
