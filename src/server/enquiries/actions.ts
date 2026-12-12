"use server";

import { redirect } from "next/navigation";
import { LeadStatus } from "@/generated/prisma/enums";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { checkFormToken } from "@/server/enquiries/form-token";
import { enquiryFormSchema } from "@/server/enquiries/payload";
import { decideEnquirySpam } from "@/server/enquiries/spam-guard";
import {
  createLead,
  deleteLead,
  disableEnquiryLink,
  enableEnquiryLink,
  setLeadStatus,
} from "@/server/enquiries/store";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

function text(form: FormData, key: string): string {
  const raw = form.get(key);
  return typeof raw === "string" ? raw : "";
}

/**
 * Public form submit. Token in the form is the only authority (no session).
 * Spam denials and success both redirect to the thank-you path so bots learn
 * nothing. Never logs phone or message text.
 */
export async function submitEnquiryAction(formData: FormData): Promise<void> {
  const token = text(formData, "token").trim();
  const back = `/c/${encodeURIComponent(token || "missing")}`;
  const thanks = `${back}?sent=1`;

  const tokenCheck = checkFormToken(text(formData, "formToken"));
  const spam = decideEnquirySpam({
    honeypot: text(formData, "company"),
    tokenCheck,
    // The hourly cap needs a DB count, so createLead enforces it; here only
    // honeypot/token can deny, before any DB read.
    createsInLastHour: 0,
  });
  if (!spam.allow) {
    redirect(thanks);
  }

  const parsed = enquiryFormSchema.safeParse({
    name: text(formData, "name"),
    phone: text(formData, "phone"),
    message: text(formData, "message"),
    serviceName: text(formData, "serviceName"),
    consent: formData.get("consent") ?? false,
  });
  if (!parsed.success) {
    const msg =
      parsed.error.issues[0]?.message ?? "Check the form and try again";
    redirect(`${back}?error=${encodeURIComponent(msg)}`);
  }

  let result;
  try {
    result = await createLead({
      token,
      name: parsed.data.name,
      phone: parsed.data.phone,
      message: parsed.data.message,
      serviceName: parsed.data.serviceName,
      consentAt: new Date(),
    });
  } catch (error) {
    // `redirect()` must stay outside this try — it throws a control-flow signal.
    console.error("submitEnquiryAction failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    redirect(
      `${back}?error=${encodeURIComponent("Something went wrong. Try again.")}`
    );
  }

  if (!result.ok) {
    if (result.reason === "not_found") {
      redirect("/c/missing");
    }
    if (result.reason === "invalid_service") {
      redirect(
        `${back}?error=${encodeURIComponent("Pick a service from the list")}`
      );
    }
    // hourly_cap: never show "sent" for a lead we dropped — a real customer
    // must know to call or WhatsApp instead. Bots already passed the token and
    // honeypot, so this reveals little.
    redirect(
      `${back}?error=${encodeURIComponent(
        "Too many enquiries right now. Please call or WhatsApp the business instead."
      )}`
    );
  }
  redirect(thanks);
}

async function requireBusinessId(): Promise<string> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  return workspace.business.id;
}

/** Owner turns on (or re-enables) the public enquiry page. */
export async function enableEnquiryLinkAction(): Promise<void> {
  const businessId = await requireBusinessId();
  await enableEnquiryLink(businessId);
  redirect("/tools/enquiries?enabled=1");
}

/** Owner turns off the public page (404) without rotating the token. */
export async function disableEnquiryLinkAction(): Promise<void> {
  const businessId = await requireBusinessId();
  await disableEnquiryLink(businessId);
  redirect("/tools/enquiries?disabled=1");
}

const LEAD_STATUSES = new Set<string>(Object.values(LeadStatus));

/** Owner updates one lead's status (tenant-scoped). */
export async function setLeadStatusAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const leadId = text(formData, "leadId");
  const status = text(formData, "status");
  if (!leadId || !LEAD_STATUSES.has(status)) {
    redirect("/tools/enquiries?error=invalid");
  }
  await setLeadStatus(businessId, leadId, status as LeadStatus);
  redirect("/tools/enquiries");
}

/** Owner deletes one lead (tenant-scoped). */
export async function deleteLeadAction(formData: FormData): Promise<void> {
  const businessId = await requireBusinessId();
  const leadId = text(formData, "leadId");
  if (!leadId) redirect("/tools/enquiries?error=invalid");
  await deleteLead(businessId, leadId);
  redirect("/tools/enquiries");
}
