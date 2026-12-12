import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ActionDetailView } from "@/components/actions/action-detail-view";

export const metadata: Metadata = { title: "Action — FoundNearBy" };

type ActionDetailPageProps = {
  params: Promise<{ actionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Promises go into a Suspense leaf; awaiting them here would block prerender (Cache Components). */
export default function ActionDetailPage({ params, searchParams }: ActionDetailPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ActionDetailFromParams params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ActionDetailFromParams({
  params,
  searchParams,
}: ActionDetailPageProps) {
  const { actionId } = await params;
  return <ActionDetailView actionId={actionId} searchParams={searchParams} />;
}
