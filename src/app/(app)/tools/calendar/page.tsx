import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { CalendarView } from "@/components/posts/calendar-view";

export const metadata: Metadata = { title: "Content calendar — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsCalendarPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <CalendarView searchParams={searchParams} />
    </Suspense>
  );
}
