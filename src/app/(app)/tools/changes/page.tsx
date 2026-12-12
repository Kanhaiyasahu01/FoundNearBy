import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ChangesView } from "@/components/guard/changes-view";

export const metadata: Metadata = { title: "Changes on Google — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsChangesPage({ searchParams }: PageProps) {
  // Pass the promise down (don't await here) so the shell stays static.
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ChangesView searchParams={searchParams} />
    </Suspense>
  );
}
