"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { draftOwnerText, type OwnerTextResult } from "@/server/gbp-agent/owner-text";

/** The signed-in owner's business, or null before setup. Everything below uses this, never an id from the caller. */
async function sessionBusiness() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  return (await getWorkspace())?.business ?? null;
}

/**
 * "Write with AI" for a reply template: the title says what it is for ("Thank you for 5 stars"), the AI fills the
 * body for the owner to edit and save. Nothing is saved here.
 */
export async function writeTemplateWithAiAction(title: string): Promise<OwnerTextResult> {
  const business = await sessionBusiness();
  if (!business) return { ok: false, error: "Finish setting up your business first." };
  const topic = typeof title === "string" ? title.trim().slice(0, 80) : "";
  if (!topic) return { ok: false, error: "Type a title first, for example: Thank you for 5 stars." };
  return draftOwnerText({
    businessId: business.id,
    businessName: business.name,
    category: business.category,
    kind: "reply_template",
    topic,
  });
}

/**
 * "Write with AI" for an enquiry: a short WhatsApp reply for the owner to read, edit and send themselves. The lead
 * is looked up inside the session's business, so another business's enquiry can never be read.
 */
export async function writeEnquiryReplyWithAiAction(leadId: string): Promise<OwnerTextResult> {
  const business = await sessionBusiness();
  if (!business) return { ok: false, error: "Finish setting up your business first." };
  if (typeof leadId !== "string" || leadId.length === 0 || leadId.length > 64) return { ok: false, error: "That enquiry could not be found." };

  const lead = await prisma.lead.findFirst({
    where: { id: leadId, businessId: business.id },
    select: { name: true, message: true, serviceName: true },
  });
  if (!lead) return { ok: false, error: "That enquiry could not be found." };

  const enquiry = [lead.serviceName ? `Service asked about: ${lead.serviceName}` : null, lead.message ? `Message: ${lead.message.slice(0, 500)}` : null]
    .filter(Boolean)
    .join("\n");
  return draftOwnerText({
    businessId: business.id,
    businessName: business.name,
    category: business.category,
    kind: "enquiry_reply",
    topic: enquiry || "The customer asked to be contacted.",
    customerName: lead.name.split(/\s+/)[0]?.slice(0, 40),
  });
}
