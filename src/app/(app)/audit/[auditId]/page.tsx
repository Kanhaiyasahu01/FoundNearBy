import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { AuditDetailView } from "@/components/audit/audit-detail-view";

export const metadata: Metadata = { title: "Audit report — FoundNearBy" };

type AuditDetailPageProps = {
  params: Promise<{ auditId: string }>;
};

/**
 * Pass the params promise into a Suspense leaf — awaiting it in the page
 * itself blocks prerender under Cache Components and can thrash the route.
 */
export default function AuditDetailPage({ params }: AuditDetailPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AuditDetailFromParams params={params} />
    </Suspense>
  );
}

async function AuditDetailFromParams({
  params,
}: {
  params: Promise<{ auditId: string }>;
}) {
  const { auditId } = await params;
  return <AuditDetailView auditId={auditId} />;
}
