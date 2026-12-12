import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { UpdatePreviewView } from "@/components/updates/update-preview-view";

export const metadata: Metadata = { title: "Weekly update and monthly report — Reports — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsUpdatesPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <UpdatePreviewView searchParams={searchParams} />
    </Suspense>
  );
}
