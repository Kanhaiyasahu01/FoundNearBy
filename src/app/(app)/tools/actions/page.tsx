import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ActionsView } from "@/components/actions/actions-view";

export const metadata: Metadata = { title: "Actions — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsActionsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ActionsView searchParams={searchParams} />
    </Suspense>
  );
}
