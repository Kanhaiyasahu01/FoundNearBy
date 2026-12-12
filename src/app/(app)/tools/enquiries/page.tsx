import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { EnquiryInbox } from "@/components/enquiry/enquiry-inbox";

export const metadata: Metadata = { title: "Enquiries — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsEnquiriesPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <EnquiryInbox searchParams={searchParams} />
    </Suspense>
  );
}
