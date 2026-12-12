import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { SiteStudio } from "@/components/sites/site-studio";

export const metadata: Metadata = { title: "Your website — FoundNearBy" };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Studio({ searchParams }: PageProps) {
  const query = await searchParams;
  return <SiteStudio error={query.error === "words"} saved={query.saved === "1"} />;
}

export default function ToolsSitePage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <Studio searchParams={searchParams} />
    </Suspense>
  );
}
