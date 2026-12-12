import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { PostsView } from "@/components/posts/posts-view";

export const metadata: Metadata = { title: "Posts — Tools — FoundNearBy" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function ToolsPostsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <PostsView searchParams={searchParams} />
    </Suspense>
  );
}
