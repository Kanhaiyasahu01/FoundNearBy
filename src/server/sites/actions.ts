"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { loadBillingState } from "@/server/billing/entitlement";
import { getWorkspace } from "@/server/business/access";
import { guardrailPackFor } from "@/server/guardrails";
import { writeSiteContent } from "@/server/sites/content";
import { isTemplateId, siteContentSchema, slugFor } from "@/server/sites/model";
import { loadSiteFacts } from "@/server/sites/store";

const PAGE = "/tools/site";

/** The signed-in owner's business. Every action works only on this one. */
async function ownBusiness() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace?.business) redirect("/onboarding");
  return { business: workspace.business, organizationId: workspace.organizationId };
}

/** Make the site, or write its words again, in the chosen template. */
export async function generateSiteAction(formData: FormData): Promise<void> {
  const { business } = await ownBusiness();
  const template = formData.get("template");
  if (!isTemplateId(template)) redirect(PAGE);
  const facts = await loadSiteFacts(business.id);
  if (!facts) redirect("/onboarding");
  const pack = guardrailPackFor(facts.category);
  const { content, byAi } = await writeSiteContent(
    business.id,
    { businessName: facts.businessName, category: facts.category, city: facts.city, services: facts.services },
    pack
  );
  await prisma.miniSite.upsert({
    where: { businessId: business.id },
    // A health or legal client's words are shown only after the owner says they have permission.
    create: { businessId: business.id, slug: slugFor(facts.businessName, business.id), template, content, byAi, showReviews: pack === "general" },
    update: { template, content, byAi },
  });
  redirect(PAGE);
}

/** Change the look, keep the words. */
export async function changeTemplateAction(formData: FormData): Promise<void> {
  const { business } = await ownBusiness();
  const template = formData.get("template");
  if (isTemplateId(template)) await prisma.miniSite.updateMany({ where: { businessId: business.id }, data: { template } });
  redirect(PAGE);
}

/** Save the owner's own words. What they type themselves is theirs to say. */
export async function saveSiteWordsAction(formData: FormData): Promise<void> {
  const { business } = await ownBusiness();
  const names = formData.getAll("serviceName");
  const descriptions = formData.getAll("serviceDescription");
  const parsed = siteContentSchema.safeParse({
    headline: formData.get("headline"),
    subheadline: formData.get("subheadline"),
    about: formData.get("about"),
    services: names.map((name, index) => ({ name, description: descriptions[index] ?? "" })),
  });
  if (!parsed.success) redirect(`${PAGE}?error=words`);
  await prisma.miniSite.updateMany({
    where: { businessId: business.id },
    data: { content: parsed.data, showReviews: formData.get("showReviews") === "on" },
  });
  redirect(`${PAGE}?saved=1`);
}

/** Put the site online, or take it off. Going online is part of a paid plan when billing is on. */
export async function publishSiteAction(formData: FormData): Promise<void> {
  const { business, organizationId } = await ownBusiness();
  const published = formData.get("publish") === "true";
  if (published) {
    const billing = await loadBillingState(organizationId);
    if (billing.enabled && !billing.subscribed) redirect("/upgrade");
  }
  await prisma.miniSite.updateMany({ where: { businessId: business.id }, data: { published } });
  redirect(PAGE);
}
