import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { FindingsView } from "@/components/findings/findings-view";

export const metadata: Metadata = { title: "Your findings — FoundNearBy" };

export default function FindingsPage() {
  // Thin page: the view reads stored data inside the Suspense, so the shell stays static.
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <FindingsView />
    </Suspense>
  );
}
