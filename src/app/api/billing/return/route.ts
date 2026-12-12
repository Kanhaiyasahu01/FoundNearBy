import { NextResponse } from "next/server";
import { saveSubscription } from "@/server/billing/entitlement";
import { getPaymentProvider } from "@/server/billing/providers";
import { getWorkspace } from "@/server/business/access";

/**
 * Where checkout sends the owner back. Nothing in the URL is trusted: the gateway adapter checks it, and it
 * only counts for the organization that started it.
 */
export async function GET(request: Request): Promise<Response> {
  const to = (path: string) => NextResponse.redirect(new URL(path, process.env.NEXT_PUBLIC_APP_URL ?? request.url));
  const workspace = await getWorkspace();
  if (!workspace) return to("/login");
  const provider = getPaymentProvider();
  try {
    const subscription = await provider?.confirmReturn(new URL(request.url).searchParams, workspace.organizationId);
    if (!provider || !subscription) return to("/upgrade?error=checkout");
    await saveSubscription(workspace.organizationId, provider.id, subscription);
  } catch (error) {
    console.error("billing: return failed", { message: error instanceof Error ? error.message : "unknown" });
    return to("/upgrade?error=checkout");
  }
  return to("/upgrade?paid=1");
}
