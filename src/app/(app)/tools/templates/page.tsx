import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { TemplatesView } from "@/components/account/templates-view";

export const metadata: Metadata = {
  title: "Reply templates — Tools — FoundNearBy",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsTemplatesPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <TemplatesView searchParams={searchParams} />
    </Suspense>
  );
}
