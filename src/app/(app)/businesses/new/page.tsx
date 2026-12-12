import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { NewBusinessView } from "@/components/businesses/new-business-view";

export const metadata: Metadata = { title: "Add business — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function NewBusinessPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <NewBusinessView searchParams={searchParams} />
    </Suspense>
  );
}
