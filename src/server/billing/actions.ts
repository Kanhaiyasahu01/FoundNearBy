"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getPaymentProvider, paymentProviderById } from "@/server/billing/providers";
import { getWorkspace } from "@/server/business/access";

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

async function requireOrganization(): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");
  return workspace.organizationId;
}

function logFailure(what: string, error: unknown): void {
  console.error(`billing: ${what} failed`, { message: error instanceof Error ? error.message : "unknown" });
}

/** Start checkout for Essentials, monthly or yearly. The price comes from the plan catalogue, never the form. */
export async function startCheckoutAction(formData: FormData): Promise<void> {
  const organizationId = await requireOrganization();
  const interval = formData.get("interval") === "year" ? "year" : "month";
  let url: string | null = null;
  try {
    url = (await getPaymentProvider()?.startCheckout({ organizationId, interval, appUrl: appUrl() })) ?? null;
  } catch (error) {
    logFailure("checkout", error);
  }
  redirect(url ?? "/upgrade?error=checkout");
}

/** Change or cancel, through whichever gateway the subscription was bought with. */
export async function manageSubscriptionAction(): Promise<void> {
  const organizationId = await requireOrganization();
  const row = await prisma.orgSubscription.findUnique({ where: { organizationId } });
  const provider = row ? paymentProviderById(row.provider) : null;
  let destination = "/upgrade?error=manage";
  if (row && provider) {
    try {
      destination = (await provider.manage(row, `${appUrl()}/upgrade`)) ?? "/upgrade?cancelled=1";
    } catch (error) {
      logFailure("manage", error);
    }
  }
  redirect(destination);
}
