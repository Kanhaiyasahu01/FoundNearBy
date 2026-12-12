import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { AutomationView } from "@/components/automation/automation-view";

export const metadata: Metadata = { title: "Automation — FoundNearBy" };

type AutomationPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Real page behind the Automation tab (agent activity + badge). The same view
 * is also reachable as Tools → Agent work → Pilot & autopilot.
 */
export default function AutomationPage({ searchParams }: AutomationPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AutomationView searchParams={searchParams} />
    </Suspense>
  );
}
