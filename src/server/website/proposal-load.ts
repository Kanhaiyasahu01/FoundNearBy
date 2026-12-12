import "server-only";

import { prisma } from "@/lib/prisma";
import { parseProfileImprovements } from "@/server/improvements/settings-model";
import { parseWebsiteSuggestions } from "@/server/website/settings-model";
import type { WebsiteProposalContext } from "@/server/website/proposal-model";

const OPEN = ["AWAITING_APPROVAL", "APPROVED", "RUNNING"] as const;

/** The Google listing's website as the snapshot stores it (display text), or null. */
function listingWebsite(snapshotData: unknown): string | null {
  const display = (snapshotData as { website?: { display?: unknown } } | null)?.website?.display;
  return typeof display === "string" && display.trim() ? display.trim() : null;
}

/**
 * Read what `decideWebsiteProposal` needs for one business: a handful of indexed reads, no network. A "test
 * tool" run (`source: dev_tool`) is left out of the open, refused and approved checks, so a tester's runs can
 * never block or delay the agent's real suggestion.
 */
export async function loadWebsiteProposalContext(businessId: string): Promise<WebsiteProposalContext | null> {
  const notDevRun = { NOT: { payload: { path: ["source"], equals: "dev_tool" } } };
  const websiteActions = { businessId, type: "WEBSITE_GENERATE" as const, ...notDevRun };

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      createdAt: true,
      website: true,
      websiteSuggestions: true,
      profileImprovements: true,
      websiteSite: { select: { status: true, externalAppId: true } },
      listingSnapshot: { select: { data: true } },
      locations: {
        where: { isPrimary: true },
        take: 1,
        select: {
          channels: {
            where: { channel: "GOOGLE_BUSINESS_PROFILE" },
            take: 1,
            select: { createdAt: true, status: true, listingVerification: true },
          },
        },
      },
    },
  });
  if (!business) return null;

  const [waiting, open, dismissed, approved, improvementRun] = await Promise.all([
    prisma.action.count({ where: { businessId, status: "AWAITING_APPROVAL" } }),
    prisma.action.count({ where: { ...websiteActions, status: { in: [...OPEN] } } }),
    prisma.action.findFirst({
      where: { ...websiteActions, status: "DISMISSED" },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
    prisma.action.findFirst({
      where: { ...websiteActions, approvedAt: { not: null } },
      orderBy: { approvedAt: "desc" },
      select: { approvedAt: true },
    }),
    prisma.agentRun.count({ where: { businessId, kind: "weekly.improvements", status: "SUCCEEDED" } }),
  ]);

  const settings = parseWebsiteSuggestions(business.websiteSuggestions);
  const improvements = parseProfileImprovements(business.profileImprovements);
  const channel = business.locations[0]?.channels[0] ?? null;

  // The Google work "has settled" when there is nothing for it to wait for: no Google connection, an unverified
  // listing (nothing can be prepared), the improvements switched off, or the first run already done.
  const googleWorkSettled =
    !channel || channel.listingVerification === "UNVERIFIED" || !improvements.enabled || improvementRun > 0;

  const site = business.websiteSite;
  return {
    enabled: settings.enabled,
    delayDays: settings.delayDays,
    siteExists: Boolean(site && (site.status === "BUILDING" || site.status === "LIVE" || site.externalAppId)),
    listingHasWebsite: listingWebsite(business.listingSnapshot?.data) !== null,
    ownerHasWebsite: Boolean(business.website?.trim()),
    clockStart: channel?.createdAt ?? business.createdAt,
    googleWorkSettled,
    waiting,
    hasOpenProposal: open > 0,
    lastDismissedAt: dismissed?.updatedAt ?? null,
    lastApprovedAt: approved?.approvedAt ?? null,
  };
}
