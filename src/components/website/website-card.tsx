import { GlobeIcon } from "lucide-react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { parseWebsiteSuggestions } from "@/server/website/settings-model";

/**
 * Where the business's website stands, in plain words. Status only: FoundNearBy suggests the build by itself
 * (it waits in Ready for the owner's OK), so there is no button here. Says "live" only when the site row says
 * LIVE, which is only ever set after the live address was checked. Renders nothing when there is nothing to say
 * (the owner has a website of their own and no site was ever built).
 */
export async function WebsiteCard({ businessId }: { businessId: string }) {
  const [business, site, waiting] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { website: true, websiteSuggestions: true } }),
    prisma.websiteSite.findUnique({ where: { businessId }, select: { status: true, liveUrl: true, lastError: true } }),
    prisma.action.findFirst({
      where: { businessId, type: "WEBSITE_GENERATE", status: { in: ["AWAITING_APPROVAL", "APPROVED", "RUNNING", "FAILED"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, lastError: true },
    }),
  ]);
  if (!business) return null;

  let message: string | null = null;
  let link: { href: string; label: string; external?: boolean } | null = null;

  if (site?.status === "LIVE" && site.liveUrl) {
    message = "Your website is live.";
    link = { href: site.liveUrl, label: "Open your website", external: true };
  } else if (site?.status === "BUILDING" || waiting?.status === "APPROVED" || waiting?.status === "RUNNING") {
    message = "Your website is being built.";
    if (waiting) link = { href: `/actions/${waiting.id}`, label: "See progress" };
  } else if (waiting?.status === "AWAITING_APPROVAL") {
    message = "FoundNearBy prepared a website for you. It waits for your OK.";
    link = { href: `/actions/${waiting.id}`, label: "Review and approve" };
  } else if (waiting?.status === "FAILED" || site?.status === "NEEDS_ATTENTION" || site?.lastError) {
    message = waiting?.lastError ?? site?.lastError ?? "Your website could not be built.";
    if (waiting) link = { href: `/actions/${waiting.id}`, label: "Open and try again" };
  } else if (!business.website?.trim() && parseWebsiteSuggestions(business.websiteSuggestions).enabled) {
    message = "You have no website yet. A few days after setup, FoundNearBy will offer to build a simple one for you to approve.";
  }
  if (!message) return null;

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <GlobeIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Website</h2>
          <p className="mt-0.5 text-sm text-brand-muted">{message}</p>
          {link ? (
            link.external ? (
              <a href={link.href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
                {link.label}
              </a>
            ) : (
              <Link href={link.href} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
                {link.label}
              </Link>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
}
