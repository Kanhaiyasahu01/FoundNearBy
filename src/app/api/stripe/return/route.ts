import { NextResponse } from "next/server";
import { saveSubscription } from "@/server/billing/entitlement";
import { stripeRequest, type CheckoutSession } from "@/server/billing/stripe";
import { getWorkspace } from "@/server/business/access";

/**
 * Where Stripe Checkout sends the owner back. The session is read from Stripe, so nothing in the URL is
 * trusted, and it only counts for the organization that started it.
 */
export async function GET(request: Request): Promise<Response> {
  const to = (path: string) => NextResponse.redirect(new URL(path, process.env.NEXT_PUBLIC_APP_URL ?? request.url));
  const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
  const workspace = await getWorkspace();
  if (!workspace) return to("/login");
  if (!/^cs_test_\w+$/.test(sessionId)) return to("/upgrade?error=checkout");
  try {
    const session = await stripeRequest<CheckoutSession>("GET", `checkout/sessions/${sessionId}`, { "expand[]": "subscription" });
    const subscription = typeof session.subscription === "object" ? session.subscription : null;
    if (session.status !== "complete" || session.client_reference_id !== workspace.organizationId || !subscription || !session.customer) {
      return to("/upgrade?error=checkout");
    }
    await saveSubscription({
      organizationId: workspace.organizationId,
      stripeCustomerId: session.customer,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
    });
  } catch (error) {
    console.error("billing: return failed", { message: error instanceof Error ? error.message : "unknown" });
    return to("/upgrade?error=checkout");
  }
  return to("/upgrade?paid=1");
}
