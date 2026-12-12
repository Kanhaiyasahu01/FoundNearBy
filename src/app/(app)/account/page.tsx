import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/components/account/account-view";
import { ContentSkeleton } from "@/components/app/app-shell";

export const metadata: Metadata = { title: "Account — FoundNearBy" };

type AccountPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AccountPage({ searchParams }: AccountPageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AccountView searchParams={searchParams} />
    </Suspense>
  );
}
