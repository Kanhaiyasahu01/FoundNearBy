import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { OnboardingView } from "@/components/onboarding/onboarding-view";

export const metadata: Metadata = { title: "Set up your business — FoundNearBy" };

type OnboardingPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function OnboardingPage({ searchParams }: OnboardingPageProps) {
  // Pass the promise down (don't await here) so the shell stays static.
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <OnboardingView searchParams={searchParams} />
    </Suspense>
  );
}
