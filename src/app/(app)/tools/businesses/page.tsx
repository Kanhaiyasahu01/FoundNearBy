import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { BusinessesView } from "@/components/businesses/businesses-view";

export const metadata: Metadata = {
  title: "Your businesses — Tools — FoundNearBy",
};

type ToolsBusinessesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsBusinessesPage({
  searchParams,
}: ToolsBusinessesPageProps) {
  // Pass the promise down (don't await here) so the shell stays static.
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <BusinessesView searchParams={searchParams} />
    </Suspense>
  );
}
