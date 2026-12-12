import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { paymentProviderById } from "@/server/billing/providers";

/** Keeps a subscription's status current (renewal failed, cancelled). An unsigned or unknown call changes nothing. */
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }): Promise<Response> {
  const provider = paymentProviderById((await params).provider);
  if (!provider) return new NextResponse(null, { status: 404 });
  const event = provider.readWebhook(await request.text(), request.headers);
  if (!event) return new NextResponse(null, { status: 400 });
  if (event.change) {
    const { subscriptionId, status } = event.change;
    await prisma.orgSubscription.updateMany({ where: { provider: provider.id, subscriptionId }, data: { status } });
  }
  return NextResponse.json({ received: true });
}
