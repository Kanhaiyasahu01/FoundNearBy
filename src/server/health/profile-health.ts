import "server-only";

import type { BusinessSnapshot } from "@/server/business/access";
import { countAwaitingApproval } from "@/server/actions/store";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { prisma } from "@/lib/prisma";

export type HealthCheckStatus = "pass" | "fail" | "soon";

export type ProfileHealthCheck = {
  id: string;
  title: string;
  detail: string;
  status: HealthCheckStatus;
  href: string | null;
};

export type ProfileHealth = {
  /** 0–100 share of applicable checks that pass (soon ignored in denominator). */
  scorePercent: number;
  passCount: number;
  failCount: number;
  checks: readonly ProfileHealthCheck[];
};

/**
 * Mobile-friendly profile health: deterministic checks over canonical data +
 * open Actions. Capability-gated items stay `soon` — never fake a Google pass.
 */
export async function evaluateProfileHealth(
  business: BusinessSnapshot
): Promise<ProfileHealth> {
  const provider = getGbpProvider();
  const caps = provider?.capabilities();
  const googleConnected = Boolean(
    business.location?.channels.some(
      (c) =>
        c.channel === "GOOGLE_BUSINESS_PROFILE" && c.status === "CONNECTED"
    )
  );

  const [awaiting, unrepliedReviews] = await Promise.all([
    countAwaitingApproval(business.id),
    prisma.action.count({
      where: {
        businessId: business.id,
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
      },
    }),
  ]);

  const checks: ProfileHealthCheck[] = [];

  checks.push({
    id: "name",
    title: "Business name",
    detail: business.name.trim()
      ? "Name is set on your FoundNearBy profile."
      : "Add your business name.",
    status: business.name.trim() ? "pass" : "fail",
    href: "/business#from-google",
  });

  checks.push({
    id: "category",
    title: "Category",
    detail: business.category.trim()
      ? "Category helps customers find you."
      : "Pick a category customers search for.",
    status: business.category.trim() ? "pass" : "fail",
    href: "/business#business-details",
  });

  const phone = business.location?.phone ?? business.location?.whatsapp;
  checks.push({
    id: "phone",
    title: "Phone or WhatsApp",
    detail: phone
      ? "Customers can reach you."
      : "Add a phone or WhatsApp number.",
    status: phone ? "pass" : "fail",
    href: "/business#contact-on-google",
  });

  checks.push({
    id: "city",
    title: "City",
    detail: business.location?.city
      ? "City is set."
      : "Add the city you serve.",
    status: business.location?.city ? "pass" : "fail",
    href: "/business#from-google",
  });

  const desc = business.description?.trim() ?? "";
  checks.push({
    id: "description",
    title: "Description",
    detail:
      desc.length >= 80
        ? "Description looks substantial."
        : "Write at least a short paragraph about what you offer.",
    status: desc.length >= 80 ? "pass" : "fail",
    href: "/business#from-google",
  });

  checks.push({
    id: "services",
    title: "Services",
    detail:
      business.services.length >= 3
        ? `You listed ${business.services.length} services.`
        : "List at least three services customers search for.",
    status: business.services.length >= 3 ? "pass" : "fail",
    href: "/business#business-services",
  });

  checks.push({
    id: "hours",
    title: "Opening hours",
    detail: business.location?.regularHours
      ? "Hours are on your profile."
      : "Set opening hours so Google stays accurate.",
    status: business.location?.regularHours ? "pass" : "fail",
    href: "/business#contact-on-google",
  });

  checks.push({
    id: "google",
    title: "Google connected",
    detail: googleConnected
      ? "A Google profile is linked."
      : provider
        ? "Connect Google to sync reviews and updates."
        : "Google channel is not configured on this server.",
    status: googleConnected ? "pass" : provider ? "fail" : "soon",
    href: provider ? "/connect-google" : null,
  });

  checks.push({
    id: "awaiting",
    title: "Open approvals",
    detail:
      awaiting === 0
        ? "Nothing waiting on you."
        : `${awaiting} change${awaiting === 1 ? "" : "s"} need approval.`,
    status: awaiting === 0 ? "pass" : "fail",
    href: "/actions",
  });

  checks.push({
    id: "reviews",
    title: "Unanswered reviews",
    detail:
      unrepliedReviews === 0
        ? "No review drafts waiting."
        : `${unrepliedReviews} review${unrepliedReviews === 1 ? "" : "s"} need a reply.`,
    status: unrepliedReviews === 0 ? "pass" : "fail",
    href: "/reviews",
  });

  if (caps?.posts !== "supported") {
    checks.push({
      id: "posts",
      title: "Google posts",
      detail: "Posting is not available on this Google connection yet.",
      status: "soon",
      href: null,
    });
  } else {
    checks.push({
      id: "posts",
      title: "Google posts",
      detail: "You can draft posts from Automation.",
      status: "pass",
      href: "/posts",
    });
  }

  if (caps?.media !== "supported") {
    checks.push({
      id: "photos",
      title: "Photos",
      detail: "Photo uploads are not available on this connection yet.",
      status: "soon",
      href: null,
    });
  } else {
    checks.push({
      id: "photos",
      title: "Photos",
      detail: "You can draft photo uploads from Automation.",
      status: "pass",
      href: "/media",
    });
  }

  const scored = checks.filter((c) => c.status !== "soon");
  const passCount = scored.filter((c) => c.status === "pass").length;
  const failCount = scored.filter((c) => c.status === "fail").length;
  const scorePercent =
    scored.length === 0
      ? 0
      : Math.round((passCount / scored.length) * 100);

  return { scorePercent, passCount, failCount, checks };
}
