import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { FREE_APPROVALS } from "@/server/billing/config";
import { loadBillingState } from "@/server/billing/entitlement";
import { planById } from "@/server/pricing/plans";

/** One line on Home saying where the owner stands on the free plan and where to upgrade. */
export async function PlanStrip({ organizationId }: { organizationId: string }) {
  const state = await loadBillingState(organizationId);
  if (state.subscribed) return null;
  const { priceUsd } = planById("essentials");
  return (
    <Link href="/upgrade" className="flex min-h-14 items-center gap-3 rounded-2xl border border-primary/30 bg-card px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">
          {state.enabled ? `Free plan: ${state.left} of ${FREE_APPROVALS} free changes left` : "You are on the free plan"}
        </span>
        <span className="block text-xs text-brand-muted">Essentials keeps your profile growing, ${priceUsd} a month.</span>
      </span>
      <span className="text-sm font-semibold text-primary">See plan</span>
      <ChevronRightIcon className="size-4 shrink-0 text-primary" aria-hidden />
    </Link>
  );
}
