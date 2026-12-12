import { redirect } from "next/navigation";
import { RazorpayCheckout } from "@/components/billing/razorpay-checkout";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getPaymentProvider } from "@/server/billing/providers";
import { getWorkspace } from "@/server/business/access";

type PayViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** For gateways that pay inside our page. The subscription must belong to this organization and be unpaid. */
export async function PayView({ searchParams }: PayViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");
  const id = String((await searchParams).subscription ?? "");
  const widget = await getPaymentProvider()
    ?.widget?.(id, workspace.organizationId)
    .catch(() => null);
  if (!widget) redirect("/upgrade?error=checkout");

  return (
    <div className="mx-auto w-full max-w-md text-center">
      <h1 className="font-display text-3xl text-ink">Complete your payment</h1>
      <p className="mt-2 text-sm text-brand-muted">Razorpay opens in a window over this page.</p>
      <RazorpayCheckout keyId={widget.keyId} subscriptionId={widget.subscriptionId} />
    </div>
  );
}
