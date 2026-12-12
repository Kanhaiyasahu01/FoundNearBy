import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { MediaView } from "@/components/media/media-view";

export const metadata: Metadata = { title: "Photos — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsPhotosPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <MediaView searchParams={searchParams} />
    </Suspense>
  );
}
