import "server-only";

import { randomBytes } from "node:crypto";
import type { LeadStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { leadDedupeKey, mergeLeadMessage } from "@/server/enquiries/dedupe";
import { ENQUIRY_HOURLY_CAP } from "@/server/enquiries/spam-guard";
import { enquiryPublicUrl } from "@/server/enquiries/url";
import { customerWhatsAppUrl } from "@/server/enquiries/wa-link";

const SERVICE_TAKE = 8;
const LEAD_PAGE_SIZE = 30;
/** Leads older than this are deleted by the daily prune. */
export const LEAD_RETENTION_DAYS = 365;

function newToken(): string {
  return randomBytes(10).toString("base64url");
}

/** Public page snapshot — only facts already on the owner profile. */
export type PublicEnquiryPage = {
  token: string;
  businessId: string;
  businessName: string;
  category: string;
  city: string | null;
  phone: string | null;
  whatsapp: string | null;
  /** Customer WhatsApp deep link, or null when no WhatsApp on file. */
  whatsappUrl: string | null;
  services: readonly string[];
};

export type LeadView = {
  id: string;
  name: string;
  phone: string;
  message: string | null;
  serviceName: string | null;
  status: LeadStatus;
  createdAt: Date;
};

export type EnquiryLinkView = {
  token: string;
  publicUrl: string;
  enabled: boolean;
};

/**
 * Load the public enquiry page in one query. Unknown or disabled tokens return
 * null (caller maps to notFound). Never invents contact channels.
 */
export async function loadPublicEnquiryPage(
  token: string
): Promise<PublicEnquiryPage | null> {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 64) return null;

  const link = await prisma.enquiryLink.findFirst({
    where: { token: trimmed, enabled: true },
    select: {
      token: true,
      businessId: true,
      business: {
        select: {
          name: true,
          category: true,
          services: {
            orderBy: { sortOrder: "asc" },
            take: SERVICE_TAKE,
            select: { name: true },
          },
          locations: {
            where: { isPrimary: true },
            take: 1,
            select: { city: true, phone: true, whatsapp: true },
          },
        },
      },
    },
  });
  if (!link) return null;

  const location = link.business.locations[0] ?? null;
  return {
    token: link.token,
    businessId: link.businessId,
    businessName: link.business.name,
    category: link.business.category,
    city: location?.city ?? null,
    phone: location?.phone ?? null,
    whatsapp: location?.whatsapp ?? null,
    whatsappUrl: customerWhatsAppUrl(
      location?.whatsapp ?? null,
      link.business.name
    ),
    services: link.business.services.map((s) => s.name),
  };
}

/**
 * Resolve businessId + WhatsApp for a public token click. One query.
 */
export async function loadEnquiryWhatsAppTarget(
  token: string
): Promise<{ businessId: string; whatsappUrl: string } | null> {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 64) return null;

  const link = await prisma.enquiryLink.findFirst({
    where: { token: trimmed, enabled: true },
    select: {
      businessId: true,
      business: {
        select: {
          name: true,
          locations: {
            where: { isPrimary: true },
            take: 1,
            select: { whatsapp: true },
          },
        },
      },
    },
  });
  if (!link) return null;
  const whatsapp = link.business.locations[0]?.whatsapp ?? null;
  const url = customerWhatsAppUrl(whatsapp, link.business.name);
  if (!url) return null;
  return { businessId: link.businessId, whatsappUrl: url };
}

/**
 * Increment today's WhatsApp click counter for the business (UTC day). One upsert.
 */
export async function recordWhatsAppClick(businessId: string, now = new Date()): Promise<void> {
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  await prisma.enquiryClickDaily.upsert({
    where: { businessId_day: { businessId, day } },
    create: { businessId, day, count: 1 },
    update: { count: { increment: 1 } },
  });
}

export type CreateLeadResult =
  | { ok: true; leadId: string; created: boolean }
  | { ok: false; reason: "not_found" | "hourly_cap" | "invalid_service" };

/**
 * Create a lead for an enabled enquiry token. Reuses the same-day dedupe key
 * (created: false). Counts creates in the last hour before insert.
 */
export async function createLead(input: {
  token: string;
  name: string;
  phone: string;
  message: string | null;
  serviceName: string | null;
  consentAt: Date;
  now?: Date;
  hourlyCap?: number;
}): Promise<CreateLeadResult> {
  const now = input.now ?? new Date();
  const page = await loadPublicEnquiryPage(input.token);
  if (!page) return { ok: false, reason: "not_found" };

  if (
    input.serviceName &&
    !page.services.includes(input.serviceName)
  ) {
    return { ok: false, reason: "invalid_service" };
  }

  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const dedupeKey = leadDedupeKey(page.businessId, input.phone, now);

  const [createsInLastHour, existing] = await Promise.all([
    prisma.lead.count({
      where: { businessId: page.businessId, createdAt: { gte: hourAgo } },
    }),
    prisma.lead.findUnique({
      where: { dedupeKey },
      select: { id: true },
    }),
  ]);

  if (existing) {
    await appendFollowUp(existing.id, input.message);
    return { ok: true, leadId: existing.id, created: false };
  }

  const cap = input.hourlyCap ?? ENQUIRY_HOURLY_CAP;
  if (createsInLastHour >= cap) {
    // Ops signal only (no PII): a sustained cap hit means abuse or a viral link.
    console.warn("enquiry.hourly_cap_hit", {
      event: "enquiry.hourly_cap_hit",
      businessId: page.businessId,
      cap,
    });
    return { ok: false, reason: "hourly_cap" };
  }

  try {
    const lead = await prisma.lead.create({
      data: {
        businessId: page.businessId,
        name: input.name,
        phone: input.phone,
        message: input.message,
        serviceName: input.serviceName,
        consentAt: input.consentAt,
        dedupeKey,
        status: "NEW",
      },
      select: { id: true },
    });
    return { ok: true, leadId: lead.id, created: true };
  } catch (error) {
    // Race on the unique dedupe key: treat as the existing lead.
    const again = await prisma.lead.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (again) {
      await appendFollowUp(again.id, input.message);
      return { ok: true, leadId: again.id, created: false };
    }
    throw error;
  }
}

/**
 * A same-day repeat from one phone must not lose what the customer wrote:
 * merge the new text into the existing lead and re-open it if the owner had
 * already marked it CONTACTED. Identical text is a double tap and is ignored.
 */
async function appendFollowUp(
  leadId: string,
  message: string | null
): Promise<void> {
  if (!message) return;
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { message: true, status: true },
  });
  if (!lead) return;
  const merged = mergeLeadMessage(lead.message, message);
  if (merged === lead.message) return;
  await prisma.lead.update({
    where: { id: leadId },
    data: {
      message: merged,
      ...(lead.status === "CONTACTED" ? { status: "NEW" as const } : {}),
    },
  });
}

/**
 * Owner inbox page: newest first, bounded. Tenant scope is the caller's
 * businessId only.
 */
export async function listLeads(
  businessId: string,
  take = LEAD_PAGE_SIZE
): Promise<LeadView[]> {
  const rows = await prisma.lead.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      phone: true,
      message: true,
      serviceName: true,
      status: true,
      createdAt: true,
    },
  });
  return rows;
}

/**
 * NEW-lead count plus the oldest arrival time for the attention feed, in one
 * aggregate query. `oldestAt` lets the feed item carry a real timestamp.
 */
export async function loadNewLeadSummary(
  businessId: string
): Promise<{ count: number; oldestAt: Date | null }> {
  const agg = await prisma.lead.aggregate({
    where: { businessId, status: "NEW" },
    _count: { _all: true },
    _min: { createdAt: true },
  });
  return { count: agg._count._all, oldestAt: agg._min.createdAt };
}

/**
 * Update lead status when it belongs to the business. Client-sent id alone is
 * never authority — returns false when the row is missing or foreign.
 */
export async function setLeadStatus(
  businessId: string,
  leadId: string,
  status: LeadStatus
): Promise<boolean> {
  const result = await prisma.lead.updateMany({
    where: { id: leadId, businessId },
    data: { status },
  });
  return result.count === 1;
}

/** Delete a lead owned by the business. Tenant-scoped. */
export async function deleteLead(
  businessId: string,
  leadId: string
): Promise<boolean> {
  const result = await prisma.lead.deleteMany({
    where: { id: leadId, businessId },
  });
  return result.count === 1;
}

/**
 * Ensure an enquiry link exists and is enabled. Creates on first turn-on;
 * re-enables without rotating the token (share stickiness).
 */
export async function enableEnquiryLink(
  businessId: string
): Promise<EnquiryLinkView> {
  const link = await prisma.enquiryLink.upsert({
    where: { businessId },
    create: { businessId, token: newToken(), enabled: true },
    update: { enabled: true },
    select: { token: true, enabled: true },
  });
  return {
    token: link.token,
    publicUrl: enquiryPublicUrl(link.token),
    enabled: link.enabled,
  };
}

/** Disable the public page (404) without deleting the token. */
export async function disableEnquiryLink(businessId: string): Promise<void> {
  await prisma.enquiryLink.updateMany({
    where: { businessId },
    data: { enabled: false },
  });
}

/** Load the owner's enquiry link, or null when never enabled. */
export async function getEnquiryLink(
  businessId: string
): Promise<EnquiryLinkView | null> {
  const link = await prisma.enquiryLink.findUnique({
    where: { businessId },
    select: { token: true, enabled: true },
  });
  if (!link) return null;
  return {
    token: link.token,
    publicUrl: enquiryPublicUrl(link.token),
    enabled: link.enabled,
  };
}

/**
 * Delete one business's leads older than LEAD_RETENTION_DAYS. Scoped to the
 * business so the per-business daily Pilot job never touches other tenants
 * (or repeats a global sweep once per business). Returns rows removed.
 */
export async function pruneOldLeads(
  businessId: string,
  now = new Date()
): Promise<number> {
  const cutoff = new Date(
    now.getTime() - LEAD_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );
  const result = await prisma.lead.deleteMany({
    where: { businessId, createdAt: { lt: cutoff } },
  });
  return result.count;
}

/** Lead counts by status + WhatsApp click sum for Reports (two parallel reads). */
export async function loadEnquiryReportStats(
  businessId: string,
  since: Date
): Promise<{
  byStatus: readonly { status: LeadStatus; count: number }[];
  whatsappClicks: number;
}> {
  const [grouped, clicks] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      where: { businessId, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.enquiryClickDaily.aggregate({
      where: { businessId, day: { gte: since } },
      _sum: { count: true },
    }),
  ]);
  return {
    byStatus: grouped.map((row) => ({
      status: row.status,
      count: row._count._all,
    })),
    whatsappClicks: clicks._sum.count ?? 0,
  };
}
