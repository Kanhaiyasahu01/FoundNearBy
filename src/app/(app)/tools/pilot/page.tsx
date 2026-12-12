import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { AutomationView } from "@/components/automation/automation-view";

export const metadata: Metadata = {
  title: "Pilot & autopilot — Tools — FoundNearBy",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsPilotPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AutomationView searchParams={searchParams} />
    </Suspense>
  );
}
