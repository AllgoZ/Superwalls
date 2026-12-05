"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Hourglass, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common/states";
import { MobileTopBar } from "@/components/layout/mobile-top-bar";
import { settlePendingCheckout } from "@/lib/checkout/settle-pending";
import {
  readPendingCheckout,
  writePendingCheckout,
  type PendingCheckout,
} from "@/lib/checkout/local-state";
import { trackBeginCheckout, trackPaymentInfo, trackShippingInfo } from "@/lib/analytics";
import { generateId } from "@/lib/id";
import { useBuyNow } from "@/lib/hooks/use-buy-now";
import { useCart } from "@/lib/hooks/use-cart";
import { useServiceQuery } from "@/lib/hooks/use-service-query";
import { useProfile, useSession } from "@/lib/hooks/use-session";
import { useTrackEvent } from "@/lib/hooks/use-track-event";
import { getAddresses, saveAddress } from "@/lib/services/addresses";
import { previewCoupon, startCheckout, type CouponPreview } from "@/lib/services/checkout";
import { ServiceError, toErrorMessage } from "@/lib/services/errors";
import { getOrderByNumber } from "@/lib/services/orders";
import { isOrderPlaced } from "@/lib/orders/status";
import { guestEmailFor } from "@/lib/guest-identity";
import type { CheckoutAddressValues } from "@/lib/validation/schemas";
import { DeliveryStep, EMPTY_ADDRESS } from "./delivery-step";
import { ReviewStep, type PayError, type PayPhase } from "./review-step";
import { CompactStepper, type CheckoutStepId } from "./stepper";

/** The saved-address table needs a real name and street; checkout makes both optional. */
function canSaveAddress(address: CheckoutAddressValues): boolean {
  return address.fullName.length >= 2 && address.line1.length >= 5;
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/** Small non-cryptographic hash: only used to tell whether the basket / contact / address changed. */
function fingerprintOf(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

interface CheckoutFlowProps {
  /** "cart" checks out the whole cart; "buy" checks out only the Buy Now item and leaves the cart alone. */
  mode?: "cart" | "buy";
}

type FlowStep = Exclude<CheckoutStepId, "confirmation">;

/**
 * Owns the page header (title + progress) and the current step, so the progress sits in the header and the whole
 * body is left for the form. Steps 1-2 are below; step 3 (confirmation) is `/checkout/return`.
 */
export function CheckoutFlow({ mode = "cart" }: CheckoutFlowProps) {
  const [step, setStep] = useState<FlowStep>("delivery");
  return (
    <>
      <MobileTopBar
        title="Checkout"
        backHref={mode === "buy" ? "/" : "/cart"}
        backLabel={mode === "buy" ? "Back to shopping" : "Back to cart"}
        hideCart
        end={<CompactStepper current={step} />}
      />
      <div className="mx-auto max-w-4xl px-4 pt-4 pb-5 sm:px-6 md:pt-8">
        <div className="mb-6 hidden items-center justify-between gap-4 md:flex">
          <h1 className="text-2xl font-extrabold text-ink">Checkout</h1>
          <CompactStepper current={step} showLabels />
        </div>
        <CheckoutSteps mode={mode} step={step} setStep={setStep} />
      </div>
    </>
  );
}

/**
 * Steps 1-2 of checkout (delivery, review & pay). Step 3 (confirmation) is `/checkout/return`, which only
 * shows success after the SERVER has verified the payment. Nothing here clears the cart until then.
 */
function CheckoutSteps({ mode, step, setStep }: { mode: "cart" | "buy"; step: FlowStep; setStep: (step: FlowStep) => void }) {
  const cartState = useCart();
  const buyNowState = useBuyNow();
  const cart = mode === "buy" ? buyNowState : cartState;
  const session = useSession();
  const addresses = useServiceQuery(getAddresses);
  const profile = useProfile();

  const [delivery, setDelivery] = useState<CheckoutAddressValues | null>(null);
  const [shouldSaveAddress, setShouldSaveAddress] = useState(true);
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [phase, setPhase] = useState<PayPhase>("idle");
  const [error, setError] = useState<PayError | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingCheckout | null>(null);
  const [coupon, setCoupon] = useState<CouponPreview | null>(null);

  // A ref-based lock closes the gap between a click and the re-render that disables the button.
  const payLock = useRef(false);

  // The stored attempt is only a hint: the SERVER says whether that order still awaits payment. A paid or cancelled one
  // is forgotten (and a paid one empties its basket), so a finished order can never leave a stale warning behind.
  useEffect(() => {
    const stored = readPendingCheckout();
    if (!stored?.orderNumber) return;
    let cancelled = false;
    getOrderByNumber(stored.orderNumber)
      .then((order) => {
        if (cancelled) return;
        if (!order) settlePendingCheckout(stored.orderNumber!, false);
        else if (isOrderPlaced(order)) settlePendingCheckout(order.orderNumber, true);
        else if (order.status === "cancelled" || order.paymentStatus === "paid" || order.paymentStatus === "refunded" || order.paymentStatus === "partially_refunded") {
          settlePendingCheckout(order.orderNumber, false);
        } else if (order.paymentStatus === "pending" || order.paymentStatus === "initiated") setPending(stored);
        // A failed payment keeps its record (a retry reuses the order) but is not worth a warning.
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const goTo = useCallback(
    (next: FlowStep) => {
      setStep(next);
      scrollToTop();
    },
    [setStep],
  );

  const signedIn = session.data?.signedIn === true;

  const pay = useCallback(async () => {
    if (payLock.current || !delivery) return;
    payLock.current = true;
    setPhase("creating");
    setError(null);

    try {
      const address = delivery;
      const items = cart.lines.map((line) => ({ productId: line.product.id, quantity: line.quantity }));

      // One idempotency key per (basket + address, which includes the mobile number). Retrying the same checkout reuses it, so the
      // server resolves to the same order; changing anything starts a fresh one.
      const fingerprint = fingerprintOf({ mode, items, address, coupon: coupon?.code ?? null });
      const stored = readPendingCheckout();
      const idempotencyKey = stored && stored.fingerprint === fingerprint ? stored.idempotencyKey : generateId("co");
      writePendingCheckout({ mode, fingerprint, idempotencyKey, startedAt: new Date().toISOString() });

      const response = await startCheckout({ idempotencyKey, address, items, couponCode: coupon?.code, whatsappOptIn });
      writePendingCheckout({
        mode,
        fingerprint,
        idempotencyKey,
        orderNumber: response.orderNumber,
        startedAt: new Date().toISOString(),
      });

      // Saving the address is best-effort and must never fail the checkout.
      const alreadySaved = (addresses.data ?? []).some(
        (saved) => saved.line1 === address.line1 && saved.pincode === address.pincode,
      );
      // Saved addresses need a name, a street and an area; checkout asks for none of them, so offer it only when typed.
      if (signedIn && shouldSaveAddress && canSaveAddress(address) && !alreadySaved) {
        saveAddress({ ...address, area: address.area || address.city }).catch(() => undefined);
      }

      trackPaymentInfo(cart.lines, coupon?.code);

      // The cart is deliberately left alone: it is cleared only once the server confirms payment.
      setRedirectUrl(response.payment.action.url);
      setPhase("redirecting");
      window.location.assign(response.payment.action.url);
    } catch (caught) {
      const message = toErrorMessage(caught);
      setError({ code: caught instanceof ServiceError ? caught.code : "UNKNOWN", message });
      // The server re-checks the coupon at payment time; if it refused, stop showing a discount that won't apply.
      if (coupon && /coupon/i.test(message)) setCoupon(null);
      toast.error(message);
      setPhase("idle");
      if (caught instanceof ServiceError && (caught.code === "OUT_OF_STOCK" || caught.code === "PRICE_CHANGED")) {
        cart.reload(); // show the customer the current stock and prices
      }
      payLock.current = false;
    }
  }, [addresses.data, cart, coupon, delivery, mode, shouldSaveAddress, signedIn, whatsappOptIn]);

  const applyCoupon = useCallback(
    async (code: string) => {
      const items = cart.lines.map((line) => ({ productId: line.product.id, quantity: line.quantity }));
      // Guests have no email: the mobile number stands in as their identity for the "once per customer" rule.
      setCoupon(await previewCoupon(code, items, delivery ? guestEmailFor(delivery.mobile) : undefined));
    },
    [cart.lines, delivery],
  );

  const lines = cart.status === "loading" || cart.status === "error" ? [] : cart.lines;
  useTrackEvent(lines.length > 0 ? mode : null, () => trackBeginCheckout(lines));

  if (cart.status === "loading") {
    return <ListSkeleton rows={3} />;
  }
  if (cart.status === "error") {
    return <ErrorState onRetry={cart.reload} />;
  }
  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag />}
        title="Nothing to check out yet"
        description={
          mode === "buy"
            ? "Pick a product and tap Buy Now to start."
            : "Your cart is empty. Add a product to get started."
        }
        action={
          <Link href="/#products" className={buttonVariants({ size: "lg" })}>
            Continue Shopping
          </Link>
        }
      />
    );
  }

  const prefillReady = session.status !== "loading" && addresses.status !== "loading" && profile.status !== "loading";
  const defaultAddress = signedIn ? (addresses.data?.find((address) => address.isDefault) ?? addresses.data?.[0]) : undefined;
  const initialValues: CheckoutAddressValues =
    delivery ??
    (defaultAddress
      ? {
          fullName: defaultAddress.fullName,
          mobile: defaultAddress.mobile,
          line1: defaultAddress.line1,
          area: defaultAddress.area,
          city: defaultAddress.city,
          state: defaultAddress.state,
          pincode: defaultAddress.pincode,
          instructions: defaultAddress.instructions ?? "",
        }
      : { ...EMPTY_ADDRESS, fullName: signedIn ? (profile.data?.fullName ?? "") : "", mobile: signedIn ? (profile.data?.mobile ?? "") : "" });

  return (
    <div className="space-y-6">
      {pending?.orderNumber ? (
        <div className="flex items-start gap-3 rounded-xl bg-brand-yellow-soft px-3.5 py-2.5 text-sm text-ink">
          <Hourglass className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            You started a payment for order <strong>{pending.orderNumber}</strong>. If you already paid, don&apos;t pay again.{" "}
            <Link
              href={`/checkout/return?order=${encodeURIComponent(pending.orderNumber)}`}
              className="font-semibold text-brand-blue underline"
            >
              Check payment status
            </Link>
          </p>
        </div>
      ) : null}

      {step === "delivery" ? (
        prefillReady ? (
          <div className="pb-24 md:pb-0">
            <DeliveryStep
              key={signedIn ? `u-${defaultAddress?.id ?? "none"}` : "guest"}
              initialValues={initialValues}
              signedIn={signedIn}
              savedAddresses={signedIn ? (addresses.data ?? []) : []}
              loginNext={mode === "buy" ? "/buy" : "/checkout"}
              onSubmit={(values) => {
                setDelivery(values);
                trackShippingInfo(cart.lines, coupon?.code);
                goTo("review");
              }}
            />
          </div>
        ) : (
          <ListSkeleton rows={4} rowClassName="h-16" />
        )
      ) : delivery ? (
        <ReviewStep
          lines={cart.lines}
          totals={
            coupon
              ? {
                  ...cart.totals,
                  // The server's number replaces any automatic discount; the total is recomputed from it.
                  discountPaise: coupon.discountPaise,
                  totalPaise: Math.max(0, cart.totals.subtotalPaise - coupon.discountPaise + cart.totals.deliveryPaise),
                }
              : cart.totals
          }
          address={delivery}
          canSaveAddress={signedIn && canSaveAddress(delivery)}
          saveAddress={shouldSaveAddress}
          onSaveAddressChange={setShouldSaveAddress}
          whatsappOptIn={whatsappOptIn}
          onWhatsappOptInChange={setWhatsappOptIn}
          onEditAddress={() => goTo("delivery")}
          onPay={pay}
          phase={phase}
          error={error}
          redirectUrl={redirectUrl}
          coupon={coupon}
          onApplyCoupon={applyCoupon}
          onRemoveCoupon={() => setCoupon(null)}
        />
      ) : null}
    </div>
  );
}
