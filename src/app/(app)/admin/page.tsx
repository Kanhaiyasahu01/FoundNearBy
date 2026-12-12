import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminView } from "@/components/admin/admin-view";
import { ContentSkeleton } from "@/components/app/app-shell";

export const metadata: Metadata = { title: "Admin — FoundNearBy" };

export default function AdminPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AdminView />
    </Suspense>
  );
}
