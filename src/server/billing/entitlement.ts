import "server-only";

import { prisma } from "@/lib/prisma";
import { FREE_APPROVALS, isPaidStatus } from "@/server/billing/config";
import { getPaymentProvider } from "@/server/billing/providers";
import type { PaymentProviderId, ProviderSubscription } from "@/server/billing/providers/types";

/** What a workspace may still do. `enabled` false means billing is off and nothing is limited. */
export type BillingState = { enabled: boolean; subscribed: boolean; used: number; left: number };

/** The billing state of one organization. Approved changes across all its businesses count. */
export async function loadBillingState(organizationId: string): Promise<BillingState> {
  if (!getPaymentProvider()) return { enabled: false, subscribed: false, used: 0, left: Number.POSITIVE_INFINITY };
  const [subscription, used] = await Promise.all([
    prisma.orgSubscription.findUnique({ where: { organizationId }, select: { status: true } }),
    prisma.action.count({ where: { business: { organizationId }, approvedAt: { not: null } } }),
  ]);
  const subscribed = isPaidStatus(subscription?.status);
  return { enabled: true, subscribed, used, left: subscribed ? Number.POSITIVE_INFINITY : Math.max(0, FREE_APPROVALS - used) };
}

/** How many more changes this business may approve now. */
export async function approvalsLeft(businessId: string): Promise<number> {
  if (!getPaymentProvider()) return Number.POSITIVE_INFINITY;
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
  return business ? (await loadBillingState(business.organizationId)).left : 0;
}

/** Save what the gateway says about an organization's subscription. */
export async function saveSubscription(organizationId: string, provider: PaymentProviderId, subscription: ProviderSubscription): Promise<void> {
  const data = { provider, ...subscription };
  await prisma.orgSubscription.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
}
