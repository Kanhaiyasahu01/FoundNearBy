"use client";

import Link from "next/link";
import Script from "next/script";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type Result = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

type RazorpayCheckoutProps = { keyId: string; subscriptionId: string };

/** Razorpay's popup. What it returns is only passed on: the server checks the signature. */
export function RazorpayCheckout({ keyId, subscriptionId }: RazorpayCheckoutProps) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  function open() {
    if (!window.Razorpay) return;
    new window.Razorpay({
      key: keyId,
      subscription_id: subscriptionId,
      name: "FoundNearBy",
      description: "Essentials",
      // A full page load on purpose: the target is an API route that redirects, not a page.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      handler: (result: Result) => window.location.assign(`/api/billing/return?${new URLSearchParams(result)}`),
    }).open();
  }

  return (
    <div className="mt-6 flex flex-col gap-3">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        onReady={() => {
          setStatus("ready");
          open();
        }}
        onError={() => setStatus("failed")}
      />
      <Button type="button" size="lg" className="h-12 w-full" disabled={status !== "ready"} onClick={open}>
        {status === "loading" ? "Opening Razorpay…" : "Pay with Razorpay"}
      </Button>
      {status === "failed" ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          Razorpay could not load. Check your connection or ad blocker, then reload.
        </p>
      ) : null}
      <Link href="/upgrade" className="text-sm font-semibold text-brand-muted">
        Back to plans
      </Link>
    </div>
  );
}
