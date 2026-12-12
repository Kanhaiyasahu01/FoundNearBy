import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SitePage } from "@/components/sites/site-page";
import { getSessionUser } from "@/server/auth/session";
import { getWorkspace } from "@/server/business/access";
import { loadSiteBySlug } from "@/server/sites/store";

type PageProps = { params: Promise<{ slug: string }> };

/** A blocking load, so an unknown or unpublished address answers a real 404. */
export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const site = await loadSiteBySlug((await params).slug);
  if (!site?.published) return { title: "Website preview", robots: { index: false, follow: false } };
  return { title: `${site.facts.businessName} — ${site.facts.category}`, description: site.content.subheadline };
}

/** A business's public website. Unpublished, it is visible only to the signed-in owner as a preview. */
export default async function PublicSiteRoute({ params }: PageProps) {
  const site = await loadSiteBySlug((await params).slug);
  if (!site) notFound();
  if (!site.published) {
    const owner = (await getSessionUser()) && (await getWorkspace())?.organizationId === site.organizationId;
    if (!owner) notFound();
  }
  return <SitePage site={site} />;
}
