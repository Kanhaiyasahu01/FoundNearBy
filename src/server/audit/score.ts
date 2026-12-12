import type {
  AuditDimension,
  EvidenceLevel,
  FindingSeverity,
} from "@/generated/prisma/enums";
import type { BusinessSnapshot } from "@/server/business/access";
import { isTestBackendExternalId } from "@/server/channels/gbp/connection";
import {
  AUDIT_DIMENSIONS,
  AUDIT_METHODOLOGY_VERSION,
  V1_UNAVAILABLE,
} from "@/server/audit/methodology";
import {
  checkWebsite,
  type WebsiteCheckResult,
} from "@/server/audit/website-check";

export type ScoredFinding = {
  dimension: AuditDimension;
  key: string;
  title: string;
  detail: string;
  severity: FindingSeverity;
  evidenceLevel: EvidenceLevel;
  actionLabel: string | null;
  actionHref: string | null;
  sortOrder: number;
};

export type DimensionScore = {
  key: AuditDimension;
  label: string;
  weight: number;
  /** 0–100 when measured; null when Not enough data. */
  score: number | null;
  status: "measured" | "unavailable";
};

export type AuditComputation = {
  methodologyVersion: string;
  overallScore: number;
  measuredCount: number;
  totalDimensions: number;
  summary: string;
  dimensions: DimensionScore[];
  findings: ScoredFinding[];
};

type MutableFinding = Omit<ScoredFinding, "sortOrder">;

function finding(
  partial: MutableFinding
): MutableFinding {
  return partial;
}

function googleChannel(business: BusinessSnapshot) {
  return business.location?.channels.find(
    (channel) => channel.channel === "GOOGLE_BUSINESS_PROFILE"
  );
}

/** Score the PROFILE dimension from the canonical record only. */
function scoreProfile(business: BusinessSnapshot): {
  score: number;
  findings: MutableFinding[];
} {
  const findings: MutableFinding[] = [];
  const location = business.location;
  let score = 0;

  const hasContact = Boolean(location?.phone || location?.whatsapp);
  const hasServices = business.services.length > 0;
  const starter =
    Boolean(business.name && business.category && location?.city) &&
    hasServices &&
    hasContact;

  if (starter) {
    score += 70;
  } else {
    if (!business.name) {
      findings.push(
        finding({
          dimension: "PROFILE",
          key: "missing_name",
          title: "Add your business name",
          detail: "Customers and search engines need a clear business name.",
          severity: "CRITICAL",
          evidenceLevel: "CANONICAL",
          actionLabel: "Complete profile",
          actionHref: "/business",
        })
      );
    }
    if (!business.category) {
      findings.push(
        finding({
          dimension: "PROFILE",
          key: "missing_category",
          title: "Add your business category",
          detail: "Category helps us recommend the right services and checks.",
          severity: "CRITICAL",
          evidenceLevel: "CANONICAL",
          actionLabel: "Complete profile",
          actionHref: "/business",
        })
      );
    }
    if (!location?.city) {
      findings.push(
        finding({
          dimension: "PROFILE",
          key: "missing_city",
          title: "Add your city",
          detail: "Local discovery needs to know where you serve customers.",
          severity: "CRITICAL",
          evidenceLevel: "CANONICAL",
          actionLabel: "Complete profile",
          actionHref: "/business",
        })
      );
    }
    if (!hasServices) {
      findings.push(
        finding({
          dimension: "PROFILE",
          key: "missing_services",
          title: "Add at least one service",
          detail: "Services tell customers what you offer.",
          severity: "CRITICAL",
          evidenceLevel: "CANONICAL",
          actionLabel: "Complete profile",
          actionHref: "/business",
        })
      );
    }
    if (!hasContact) {
      findings.push(
        finding({
          dimension: "PROFILE",
          key: "missing_contact",
          title: "Add a phone or WhatsApp number",
          detail: "Either one is enough so customers can reach you.",
          severity: "CRITICAL",
          evidenceLevel: "CANONICAL",
          actionLabel: "Complete profile",
          actionHref: "/business",
        })
      );
    }
    // Partial credit so a half-filled profile is not stuck at 0.
    score +=
      (business.name ? 14 : 0) +
      (business.category ? 14 : 0) +
      (location?.city ? 14 : 0) +
      (hasServices ? 14 : 0) +
      (hasContact ? 14 : 0);
  }

  if (business.description?.trim()) {
    score += 15;
  } else {
    findings.push(
      finding({
        dimension: "PROFILE",
        key: "missing_description",
        title: "Add a short description",
        detail: "Two or three sentences in your own words help customers trust you.",
        severity: "MEDIUM",
        evidenceLevel: "CANONICAL",
        actionLabel: "Add description",
        actionHref: "/business",
      })
    );
  }

  const addressOk =
    business.type === "SERVICE_AREA" || Boolean(location?.address?.trim());
  if (addressOk) {
    score += 15;
  } else {
    findings.push(
      finding({
        dimension: "PROFILE",
        key: "missing_address",
        title: "Add your full address",
        detail: "Skip this if you travel to customers — pick “I go to customers” instead.",
        severity: "MEDIUM",
        evidenceLevel: "CANONICAL",
        actionLabel: "Add address",
        actionHref: "/business",
      })
    );
  }

  return { score: Math.min(100, score), findings };
}

/** Score conversion readiness from contact + website presence on our record. */
function scoreConversion(business: BusinessSnapshot): {
  score: number;
  findings: MutableFinding[];
} {
  const findings: MutableFinding[] = [];
  const location = business.location;
  let score = 0;

  if (location?.phone) score += 35;
  if (location?.whatsapp) score += 35;
  if (!location?.phone && !location?.whatsapp) {
    findings.push(
      finding({
        dimension: "CONVERSION",
        key: "no_contact_channel",
        title: "Customers cannot contact you",
        detail: "Add a phone or WhatsApp number so enquiries have somewhere to go.",
        severity: "CRITICAL",
        evidenceLevel: "CANONICAL",
        actionLabel: "Add contact",
        actionHref: "/business",
      })
    );
  } else if (!location.phone || !location.whatsapp) {
    findings.push(
      finding({
        dimension: "CONVERSION",
        key: "single_contact_channel",
        title: "Add both phone and WhatsApp if you use them",
        detail: "Many Indian customers prefer WhatsApp. Showing both improves reach.",
        severity: "LOW",
        evidenceLevel: "CANONICAL",
        actionLabel: "Update contact",
        actionHref: "/business",
      })
    );
  }

  // Website gap is owned by the WEBSITE dimension — only award points here.
  if (business.website) score += 30;

  return { score: Math.min(100, score), findings };
}

/** Light Google presence: pasted link only — never claims a live GBP audit. */
function scoreGoogle(business: BusinessSnapshot): {
  score: number;
  findings: MutableFinding[];
} {
  const findings: MutableFinding[] = [];
  const channel = googleChannel(business);
  // A sandbox or local-replica connection is test data, never evidence of a real Google profile.
  const connected =
    channel?.status === "CONNECTED" &&
    !isTestBackendExternalId(channel.externalId);

  if (!channel?.url && !connected) {
    findings.push(
      finding({
        dimension: "GOOGLE",
        key: "missing_google_link",
        title: "Add your Google Maps / Business Profile link",
        detail:
          "Paste the link so we know where you are on Google. Connecting for live updates comes later — nothing changes on Google without your approval.",
        severity: "HIGH",
        evidenceLevel: "CANONICAL",
        actionLabel: "Add Google link",
        actionHref: "/business",
      })
    );
    return { score: 20, findings };
  }

  if (connected) {
    findings.push(
      finding({
        dimension: "GOOGLE",
        key: "google_connected",
        title: "Google Business Profile is connected",
        detail: "We can deepen this audit with live profile data on the next connected run.",
        severity: "INFO",
        evidenceLevel: "CONNECTED",
        actionLabel: null,
        actionHref: null,
      })
    );
    return { score: 100, findings };
  }

  findings.push(
    finding({
      dimension: "GOOGLE",
      key: "google_link_on_file",
      title: "Google link on file",
      detail:
        "We saved your Maps link. Connect Google later for a full profile check — review-only for now.",
      severity: "INFO",
      evidenceLevel: "CANONICAL",
      actionLabel: null,
      actionHref: null,
    })
  );
  return { score: 70, findings };
}

/** Website dimension: missing URL is a measured gap; live check is PUBLIC evidence. */
function scoreWebsite(
  business: BusinessSnapshot,
  check: WebsiteCheckResult | null
): { score: number; findings: MutableFinding[] } {
  const findings: MutableFinding[] = [];

  if (!business.website) {
    findings.push(
      finding({
        dimension: "WEBSITE",
        key: "missing_website",
        title: "Add a website (or skip for now)",
        detail:
          "No website yet. You can still improve Google and WhatsApp — a site can come later.",
        severity: "HIGH",
        evidenceLevel: "CANONICAL",
        actionLabel: "Add website",
        actionHref: "/business",
      })
    );
    return { score: 0, findings };
  }

  if (!check) {
    findings.push(
      finding({
        dimension: "WEBSITE",
        key: "website_unchecked",
        title: "Website on file (not verified)",
        detail: "We could not run a live check this time. Your saved URL is still recorded.",
        severity: "INFO",
        evidenceLevel: "CANONICAL",
        actionLabel: "Review website",
        actionHref: "/business",
      })
    );
    return { score: 50, findings };
  }

  if (!check.ok) {
    findings.push(
      finding({
        dimension: "WEBSITE",
        key: "website_unreachable",
        title: "We could not open your website",
        detail: check.error ?? "The site did not respond. Check the URL is correct and public.",
        severity: "HIGH",
        evidenceLevel: "PUBLIC",
        actionLabel: "Fix website URL",
        actionHref: "/business",
      })
    );
    return { score: 25, findings };
  }

  let score = 70;
  if (check.https) {
    score += 20;
  } else {
    findings.push(
      finding({
        dimension: "WEBSITE",
        key: "website_no_https",
        title: "Website is not on HTTPS",
        detail: "Browsers warn on insecure sites. Ask your host to enable HTTPS.",
        severity: "MEDIUM",
        evidenceLevel: "PUBLIC",
        actionLabel: "Review website",
        actionHref: "/business",
      })
    );
  }

  if (check.title) {
    score += 10;
  } else {
    findings.push(
      finding({
        dimension: "WEBSITE",
        key: "website_no_title",
        title: "Website page title is missing",
        detail: "A clear title helps Google and customers understand the page.",
        severity: "LOW",
        evidenceLevel: "PUBLIC",
        actionLabel: null,
        actionHref: null,
      })
    );
  }

  return { score: Math.min(100, score), findings };
}

function unavailableFindings(): MutableFinding[] {
  return [
    finding({
      dimension: "DIRECTORY",
      key: "directories_unavailable",
      title: "Directory checks coming soon",
      detail: "JustDial, Sulekha and other India directories are not measured in this version.",
      severity: "INFO",
      evidenceLevel: "UNAVAILABLE",
      actionLabel: null,
      actionHref: null,
    }),
    finding({
      dimension: "REVIEWS",
      key: "reviews_unavailable",
      title: "Review checks coming soon",
      detail: "Connect Google later to include ratings and review response coverage.",
      severity: "INFO",
      evidenceLevel: "UNAVAILABLE",
      actionLabel: null,
      actionHref: null,
    }),
    finding({
      dimension: "AI_SEARCH",
      key: "ai_search_unavailable",
      title: "AI search visibility coming soon",
      detail: "We will check how you appear in AI answers in a later release.",
      severity: "INFO",
      evidenceLevel: "UNAVAILABLE",
      actionLabel: null,
      actionHref: null,
    }),
  ];
}

function buildSummary(
  overall: number,
  measuredCount: number,
  findings: ScoredFinding[]
): string {
  const actionable = findings.filter(
    (item) =>
      item.evidenceLevel !== "UNAVAILABLE" &&
      item.severity !== "INFO" &&
      item.actionHref
  );
  if (actionable.length === 0) {
    return `Score ${overall}/100 from ${measuredCount} areas we can measure today. Your basics look solid — keep facts up to date.`;
  }
  const top = actionable[0];
  return `Score ${overall}/100 from ${measuredCount} areas. Start with: ${top.title}.`;
}

/**
 * Run the v1 review-only audit against a business snapshot.
 * Optionally probes the website (PUBLIC evidence); never calls GBP Edit APIs.
 */
export async function computeVisibilityAudit(
  business: BusinessSnapshot
): Promise<AuditComputation> {
  const websiteCheck = business.website
    ? await checkWebsite(business.website)
    : null;

  const profile = scoreProfile(business);
  const website = scoreWebsite(business, websiteCheck);
  const conversion = scoreConversion(business);
  const google = scoreGoogle(business);

  const measured: Record<string, number> = {
    PROFILE: profile.score,
    WEBSITE: website.score,
    CONVERSION: conversion.score,
    GOOGLE: google.score,
  };

  const dimensions: DimensionScore[] = AUDIT_DIMENSIONS.map((meta) => {
    if (V1_UNAVAILABLE.has(meta.key)) {
      return {
        key: meta.key,
        label: meta.label,
        weight: meta.weight,
        score: null,
        status: "unavailable" as const,
      };
    }
    return {
      key: meta.key,
      label: meta.label,
      weight: meta.weight,
      score: measured[meta.key] ?? 0,
      status: "measured" as const,
    };
  });

  const measuredDims = dimensions.filter((dim) => dim.status === "measured");
  const weightSum = measuredDims.reduce((sum, dim) => sum + dim.weight, 0);
  const overallScore =
    weightSum === 0
      ? 0
      : Math.round(
          measuredDims.reduce(
            (sum, dim) => sum + (dim.score ?? 0) * dim.weight,
            0
          ) / weightSum
        );

  const rawFindings = [
    ...profile.findings,
    ...website.findings,
    ...conversion.findings,
    ...google.findings,
    ...unavailableFindings(),
  ];

  // Actionable gaps first, then info / unavailable — severity order for the UI.
  const severityRank: Record<FindingSeverity, number> = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
    INFO: 4,
  };
  const findings: ScoredFinding[] = rawFindings
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity])
    .map((item, index) => ({ ...item, sortOrder: index }));

  return {
    methodologyVersion: AUDIT_METHODOLOGY_VERSION,
    overallScore,
    measuredCount: measuredDims.length,
    totalDimensions: AUDIT_DIMENSIONS.length,
    summary: buildSummary(overallScore, measuredDims.length, findings),
    dimensions,
    findings,
  };
}
