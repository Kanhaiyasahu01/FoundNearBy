import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { WebsiteToolView } from "@/components/website/website-tool-view";

export const metadata: Metadata = { title: "Website builder (test) — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** The website test tool. Off in production: the view returns Not found there. */
export default function ToolsWebsitePage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <WebsiteToolView searchParams={searchParams} />
    </Suspense>
  );
}
