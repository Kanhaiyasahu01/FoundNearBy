import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { FREE_APPROVALS } from "@/server/billing/config";
import { loadBillingState } from "@/server/billing/entitlement";
import { isDemoOrganization } from "@/server/demo/config";
import { formatInr, planById } from "@/server/pricing/plans";

/** One line on Account saying which plan the owner is on and where to upgrade. The demo plan says it is sample data. */
export async function PlanStrip({ organizationId }: { organizationId: string }) {
  const state = await loadBillingState(organizationId);
  if (state.subscribed) return null;
  const { priceInr } = planById("essentials");
  const demo = isDemoOrganization(organizationId);
  const title = demo
    ? "Demo plan"
    : state.enabled
      ? `Free plan: ${state.left} of ${FREE_APPROVALS} free changes left`
      : "You are on the free plan";
  const detail = demo
    ? "This workspace holds sample data, and nothing is sent to Google."
    : `Essentials keeps your profile growing, ${formatInr(priceInr)} a month.`;
  return (
    <Link href="/upgrade" className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs text-brand-muted">{detail}</span>
      </span>
      <span className="text-sm font-semibold text-accent-ink">See plan</span>
      <ChevronRightIcon className="size-4 shrink-0 text-accent-ink" aria-hidden />
    </Link>
  );
}
