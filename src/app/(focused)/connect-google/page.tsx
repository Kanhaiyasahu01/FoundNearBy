import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { ConnectGoogleView } from "@/components/onboarding/connect-google-view";

export const metadata: Metadata = { title: "Import from Google — FoundNearBy" };

type ConnectGooglePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ConnectGooglePage({
  searchParams,
}: ConnectGooglePageProps) {
  // Pass the promise down (don't await here) so the shell stays static.
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ConnectGoogleView searchParams={searchParams} />
    </Suspense>
  );
}
