import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/checkout/checkout-flow";

export const metadata: Metadata = { title: "Buy Now" };

/** Single-product checkout started from the Buy Now sheet. The cart is not involved. */
export default function BuyNowPage() {
  return (
    <CheckoutFlow mode="buy" />
  );
}
