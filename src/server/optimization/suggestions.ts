import "server-only";

import type { BusinessSnapshot } from "@/server/business/access";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { countAwaitingApproval } from "@/server/actions/store";
import { prisma } from "@/lib/prisma";

export type OptimizationSuggestion = {
  id: string;
  kind: "fix" | "suggested" | "soon";
  title: string;
  href: string | null;
  detail: string;
};

/**
 * Optimization list from canonical facts + capabilities.
 * Posts/photos stay `soon` while the GBP backend reports unsupported.
 */
export async function listOptimizationSuggestions(
  business: BusinessSnapshot
): Promise<OptimizationSuggestion[]> {
  const items: OptimizationSuggestion[] = [];
  const provider = getGbpProvider();
  const caps = provider?.capabilities();

  if (!business.description || business.description.trim().length < 80) {
    items.push({
      id: "description",
      kind: "suggested",
      title: "Suggested: Refresh business description with local keywords",
      href: "/business#from-google",
      detail: "Edit your FoundNearBy profile description, then approve the Google update from Actions.",
    });
  }

  if (business.services.length < 5) {
    items.push({
      id: "services",
      kind: "fix",
      title: `Fix: Add more services (you have ${business.services.length})`,
      href: "/business#business-services",
      detail: "List the services customers search for so your profile and site stay consistent.",
    });
  }

  if (!business.location?.regularHours) {
    items.push({
      id: "hours",
      kind: "fix",
      title: "Fix: Set opening hours",
      href: "/business#contact-on-google",
      detail: "Hours sync to Google through the action spine when they differ.",
    });
  }

  const [awaiting, unanswered] = await Promise.all([
    countAwaitingApproval(business.id),
    prisma.action.count({
      where: {
        businessId: business.id,
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
      },
    }),
  ]);
  if (awaiting > 0) {
    items.push({
      id: "awaiting",
      kind: "fix",
      title: `Fix: ${awaiting} change${awaiting === 1 ? "" : "s"} need your approval`,
      href: "/actions",
      detail: "Approve, edit, or dismiss before anything is sent.",
    });
  }
  if (unanswered > 0) {
    items.push({
      id: "reviews",
      kind: "fix",
      title: `Fix: Reply to ${unanswered} review${unanswered === 1 ? "" : "s"}`,
      href: "/reviews",
      detail: "Drafts are ready on Reviews — approve or turn on autopilot.",
    });
  }

  if (caps?.posts !== "supported") {
    items.push({
      id: "posts",
      kind: "soon",
      title: "Soon: Post at least every 5 days with target keywords",
      href: null,
      detail: "GBP posts are not available on this Google connection yet.",
    });
  }

  if (caps?.media !== "supported") {
    items.push({
      id: "photos",
      kind: "soon",
      title: "Soon: Upload high-quality photos",
      href: null,
      detail: "Photo uploads are not available on this Google connection yet.",
    });
  }

  return items;
}
