import "server-only";

import { prisma } from "@/lib/prisma";
import { formatRegularHours, parseRegularHours } from "@/server/business/hours";
import { isTemplateId, siteContentSchema, type SiteContent, type TemplateId } from "@/server/sites/model";

/** What a site shows about the business. Read live, so a changed phone number is never stale. */
export type SiteFacts = {
  businessId: string;
  businessName: string;
  category: string;
  city: string | null;
  addressLine: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  hours: string[];
  services: string[];
  reviews: { stars: number; text: string }[];
};

/** A stored site with the live facts it shows. */
export type SiteView = { slug: string; template: TemplateId; content: SiteContent; published: boolean; byAi: boolean; showReviews: boolean; updatedAt: Date; facts: SiteFacts };

/** The live public facts of a business. */
export async function loadSiteFacts(businessId: string): Promise<SiteFacts | null> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      name: true,
      category: true,
      locations: { orderBy: { isPrimary: "desc" }, take: 1 },
      services: { orderBy: { sortOrder: "asc" }, take: 6, select: { name: true } },
      reviews: {
        where: { starRating: { gte: 4 }, comment: { not: null } },
        orderBy: [{ starRating: "desc" }, { reviewedAt: "desc" }],
        take: 3,
        select: { starRating: true, comment: true },
      },
    },
  });
  if (!business) return null;
  const location = business.locations[0];
  const hours = parseRegularHours(location?.regularHours);
  return {
    businessId,
    businessName: business.name,
    category: business.category,
    city: location?.city || null,
    addressLine: [location?.address, location?.locality, location?.city, location?.state, location?.postalCode].filter(Boolean).join(", ") || null,
    phone: location?.phone || null,
    whatsapp: location?.whatsapp || null,
    email: location?.email || null,
    hours: hours ? formatRegularHours(hours).split("; ").filter(Boolean) : [],
    services: business.services.map((service) => service.name),
    // Reviewer names are never published.
    reviews: business.reviews.map((review) => ({ stars: review.starRating ?? 5, text: (review.comment ?? "").slice(0, 280) })),
  };
}

type Row = { businessId: string; slug: string; template: string; content: unknown; published: boolean; byAi: boolean; showReviews: boolean; updatedAt: Date };

async function view(row: Row | null): Promise<SiteView | null> {
  if (!row) return null;
  const content = siteContentSchema.safeParse(row.content);
  const facts = await loadSiteFacts(row.businessId);
  if (!content.success || !facts) return null;
  return {
    slug: row.slug,
    template: isTemplateId(row.template) ? row.template : "sky",
    content: content.data,
    published: row.published,
    byAi: row.byAi,
    showReviews: row.showReviews,
    updatedAt: row.updatedAt,
    facts: row.showReviews ? facts : { ...facts, reviews: [] },
  };
}

/** The owner's own site, or null. */
export async function loadSiteOfBusiness(businessId: string): Promise<SiteView | null> {
  return view(await prisma.miniSite.findUnique({ where: { businessId } }));
}

/** The site at a public address, or null. */
export async function loadSiteBySlug(slug: string): Promise<(SiteView & { organizationId: string }) | null> {
  const row = await prisma.miniSite.findUnique({ where: { slug }, include: { business: { select: { organizationId: true } } } });
  const site = await view(row);
  return site && row ? { ...site, organizationId: row.business.organizationId } : null;
}
