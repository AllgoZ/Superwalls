import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/common/states";
import { ShipmentLookup } from "@/components/orders/shipment-lookup";
import { TrackOrder } from "@/components/orders/track-order";

export const metadata: Metadata = { title: "Track an order", robots: { index: false } };

function PrivateLookup({ orderNumber }: { orderNumber: string }) {
  return (
    <section>
      <h2 className="mb-1 text-lg font-bold text-ink">Full order details</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Ordered without an account? Enter your order number and the tracking code from your private tracking link.
      </p>
      <TrackOrder initialOrderNumber={orderNumber} />
    </section>
  );
}

export default function TrackPage({ searchParams }: PageProps<"/track">) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:px-6 md:pt-8">
      <h1 className="mb-1 text-2xl font-extrabold text-ink">Track an order</h1>
      <p className="mb-5 text-sm text-muted-foreground">See where your parcel is with your order number or DTDC tracking number.</p>
      <Suspense fallback={<ListSkeleton rows={2} />}>
        {searchParams.then(({ o }) =>
          // A private tracking link (?o=…#t=…) is about that order's details, so those come first.
          typeof o === "string" && o ? (
            <div className="space-y-8">
              <PrivateLookup orderNumber={o} />
              <ShipmentLookup />
            </div>
          ) : (
            <div className="space-y-8">
              <ShipmentLookup />
              <PrivateLookup orderNumber="" />
            </div>
          ),
        )}
      </Suspense>
    </div>
  );
}
