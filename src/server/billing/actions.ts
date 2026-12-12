"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { stripeRequest, type CheckoutSession } from "@/server/billing/stripe";
import { getWorkspace } from "@/server/business/access";
import { prisma } from "@/lib/prisma";
import { planById, yearlyPriceUsd } from "@/server/pricing/plans";

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

async function requireOrganization(): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");
  return workspace.organizationId;
}

/** Start Stripe Checkout for Essentials, monthly or yearly. The price comes from the plan catalogue, never the form. */
export async function startCheckoutAction(formData: FormData): Promise<void> {
  const organizationId = await requireOrganization();
  const yearly = formData.get("interval") === "year";
  const plan = planById("essentials");
  let url: string | null = null;
  try {
    const session = await stripeRequest<CheckoutSession>("POST", "checkout/sessions", {
      mode: "subscription",
      client_reference_id: organizationId,
      "subscription_data[metadata][organizationId]": organizationId,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String((yearly ? yearlyPriceUsd(plan.priceUsd) : plan.priceUsd) * 100),
      "line_items[0][price_data][recurring][interval]": yearly ? "year" : "month",
      "line_items[0][price_data][product_data][name]": `FoundNearBy ${plan.name}`,
      success_url: `${appUrl()}/api/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl()}/upgrade`,
    });
    url = session.url;
  } catch (error) {
    console.error("billing: checkout failed", { message: error instanceof Error ? error.message : "unknown" });
  }
  redirect(url ?? "/upgrade?error=checkout");
}

/** Open Stripe's own page to change the card or cancel. */
export async function openBillingPortalAction(): Promise<void> {
  const organizationId = await requireOrganization();
  const row = await prisma.orgSubscription.findUnique({ where: { organizationId }, select: { stripeCustomerId: true } });
  let url: string | null = null;
  if (row) {
    try {
      const session = await stripeRequest<{ url: string }>("POST", "billing_portal/sessions", {
        customer: row.stripeCustomerId,
        return_url: `${appUrl()}/upgrade`,
      });
      url = session.url;
    } catch (error) {
      console.error("billing: portal failed", { message: error instanceof Error ? error.message : "unknown" });
    }
  }
  redirect(url ?? "/upgrade?error=portal");
}
