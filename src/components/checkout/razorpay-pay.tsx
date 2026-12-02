"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { RazorpaySessionResponse } from "@/lib/checkout/contract";
import { getGuestToken } from "@/lib/checkout/local-state";
import { formatINR } from "@/lib/formatters";
import { apiPost } from "@/lib/services/api";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

interface CheckoutResult {
  razorpay_payment_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

/**
 * Hands the customer to Razorpay's checkout. Nothing here decides the outcome: the signed result is sent to the
 * server, which verifies it, and the status screen then shows only what the server recorded.
 */
export function RazorpayPay({ providerOrderId, orderNumber }: { providerOrderId: string; orderNumber: string }) {
  const [info, setInfo] = useState<RazorpaySessionResponse | "unavailable" | null>(null);
  const [script, setScript] = useState<"loading" | "ready" | "failed">("loading");
  const [verifying, setVerifying] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const opened = useRef(false);
  const router = useRouter();
  const statusUrl = `/checkout/return?order=${encodeURIComponent(orderNumber)}`;

  useEffect(() => {
    let cancelled = false;
    apiPost<RazorpaySessionResponse>(
      "/api/payments/razorpay/session",
      { providerOrderId, token: getGuestToken(orderNumber) },
      { auth: true },
    )
      .then((session) => {
        if (cancelled) return;
        if (session.orderNumber !== orderNumber) setInfo("unavailable");
        else if (!session.payable) router.replace(statusUrl);
        else setInfo(session);
      })
      .catch(() => {
        if (!cancelled) setInfo("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [orderNumber, providerOrderId, router, statusUrl]);

  const session = info && info !== "unavailable" ? info : null;

  const openCheckout = useCallback(() => {
    if (!session || !window.Razorpay) return;
    setDismissed(false);
    new window.Razorpay({
      key: session.keyId,
      order_id: session.providerOrderId,
      amount: session.amountPaise,
      currency: session.currency,
      name: "SuperWalls",
      description: `Order ${session.orderNumber}`,
      prefill: session.prefill,
      theme: { color: "#0654B4" },
      modal: { ondismiss: () => setDismissed(true) },
      handler: async (result: CheckoutResult) => {
        setVerifying(true);
        try {
          await apiPost("/api/payments/verify", {
            provider: "razorpay",
            providerOrderId: session.providerOrderId,
            providerPaymentId: result.razorpay_payment_id,
            signature: result.razorpay_signature,
          });
        } catch {
          // The webhook confirms the payment independently; the status screen keeps checking.
        }
        router.replace(statusUrl);
      },
    }).open();
  }, [router, session, statusUrl]);

  // Open once by itself; if the customer closes it, the button below opens it again.
  useEffect(() => {
    if (opened.current || script !== "ready" || !session) return;
    opened.current = true;
    openCheckout();
  }, [openCheckout, script, session]);

  return (
    <>
      <Script src={CHECKOUT_SCRIPT} onReady={() => setScript("ready")} onError={() => setScript("failed")} />
      {info === "unavailable" || script === "failed" ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">
            {script === "failed"
              ? "We couldn't load the payment window. Check your connection and try again."
              : "This payment page isn't available."}
          </p>
          {script === "failed" ? (
            <Button size="lg" onClick={() => window.location.reload()}>
              Try again
            </Button>
          ) : null}
          <Link href={statusUrl} className={buttonVariants({ size: "lg", variant: "outline" })}>
            Check payment status
          </Link>
        </div>
      ) : !session ? (
        <p className="text-center text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="space-y-5 rounded-2xl border bg-white p-6">
          <div>
            <p className="text-sm text-muted-foreground">Order {session.orderNumber}</p>
            <p className="text-3xl font-extrabold tabular-nums text-ink">{formatINR(session.amountPaise)}</p>
          </div>
          {dismissed && !verifying ? (
            <p role="status" className="rounded-xl bg-brand-yellow-soft px-3 py-2.5 text-sm text-ink">
              Payment not completed. Nothing was charged. You can try again below.
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            <Button size="lg" onClick={openCheckout} disabled={script !== "ready" || verifying} aria-busy={verifying}>
              {verifying || script !== "ready" ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
              {verifying ? "Confirming your payment…" : `Pay ${formatINR(session.amountPaise)}`}
            </Button>
            <Link href={statusUrl} className={buttonVariants({ size: "lg", variant: "ghost" })}>
              Check payment status
            </Link>
          </div>
          <p className="text-center text-xs text-muted-foreground">Payments are processed securely by Razorpay.</p>
        </div>
      )}
    </>
  );
}
