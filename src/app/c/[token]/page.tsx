import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicEnquiryPageView } from "@/components/enquiry/public-enquiry-page";
import { loadPublicEnquiryPage } from "@/server/enquiries/store";

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = {
  title: "Enquiry — FoundNearBy",
  robots: { index: false, follow: false },
};

/**
 * Allow a blocking data load so unknown tokens return HTTP 404 (Suspense
 * would stream 200 then notFound). Guest page is tiny; LCP cost is one DB read.
 */
export const instant = false;

/**
 * Guest enquiry page (no app shell). Awaits params at the page root so a
 * missing/disabled token returns a real HTTP 404 (not a streamed 200 +
 * notFound inside Suspense — see Next notFound docs).
 */
export default async function PublicEnquiryRoute({
  params,
  searchParams,
}: PageProps) {
  const { token } = await params;
  const page = await loadPublicEnquiryPage(token);
  if (!page) notFound();

  const q = await searchParams;
  const rawError = q.error;
  const error = (Array.isArray(rawError) ? rawError[0] : rawError)?.slice(0, 200);
  const sent = q.sent === "1";

  return <PublicEnquiryPageView page={page} sent={sent} error={error} />;
}
