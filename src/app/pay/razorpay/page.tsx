import type { Metadata } from "next";
import { Suspense } from "react";
import { RazorpayPay } from "@/components/checkout/razorpay-pay";
import { ORDER_NUMBER_REGEX } from "@/lib/checkout/contract";

export const metadata: Metadata = { title: "Payment", robots: { index: false } };

/** Opens Razorpay's checkout for a session the server already created. Paying is confirmed only by the server. */
export default function RazorpayPayPage({ searchParams }: PageProps<"/pay/razorpay">) {
  return (
    <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <Suspense fallback={null}>
        {searchParams.then(({ o, order }) => {
          const providerOrderId = typeof o === "string" ? o : "";
          const orderNumber = typeof order === "string" ? order : "";
          return providerOrderId && ORDER_NUMBER_REGEX.test(orderNumber) ? (
            <RazorpayPay providerOrderId={providerOrderId} orderNumber={orderNumber} />
          ) : (
            <p className="text-center text-sm text-muted-foreground">That payment link isn&apos;t valid.</p>
          );
        })}
      </Suspense>
    </main>
  );
}
