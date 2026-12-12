import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidSignature } from "@/server/billing/stripe";

type SubscriptionEvent = { type: string; data: { object: { id: string; status: string } } };

/** Keeps a subscription's status current (renewal failed, cancelled). Closed when no secret is set. */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return new NextResponse(null, { status: 404 });
  const payload = await request.text();
  if (!isValidSignature(payload, request.headers.get("stripe-signature") ?? "", secret)) {
    return new NextResponse(null, { status: 400 });
  }
  const event = JSON.parse(payload) as SubscriptionEvent;
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const { id, status } = event.data.object;
    await prisma.orgSubscription.updateMany({ where: { stripeSubscriptionId: id }, data: { status } });
  }
  return NextResponse.json({ received: true });
}
