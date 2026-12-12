import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { AuditView } from "@/components/audit/audit-view";

export const metadata: Metadata = { title: "Audit — Tools — FoundNearBy" };

export default function ToolsAuditPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AuditView />
    </Suspense>
  );
}
