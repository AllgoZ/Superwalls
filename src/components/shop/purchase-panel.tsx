"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuantityStepper } from "@/components/common/quantity-stepper";
import { trackCartChange } from "@/lib/analytics";
import { maxQuantityFor } from "@/lib/commerce/pricing";
import { formatINR } from "@/lib/formatters";
import { useBuyNowStore } from "@/lib/stores/buy-now-store";
import { getCartQuantity, useCartStore } from "@/lib/stores/cart-store";
import type { Product } from "@/lib/types";

/**
 * The quantity selector IS the cart: + adds, - removes, 0 takes the product out. Changes are applied to the local cart
 * immediately (no network, no toast), so the control never waits. Buy Now buys the chosen quantity (1 when nothing
 * is in the cart yet). Sticks to the bottom of the screen on mobile (this route has no bottom nav).
 */
export function PurchasePanel({ product }: { product: Product }) {
  const router = useRouter();
  const items = useCartStore((state) => state.items);
  const addItem = useCartStore((state) => state.addItem);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const startBuyNow = useBuyNowStore((state) => state.start);

  const max = maxQuantityFor(product);
  const inCart = getCartQuantity(items, product.id);
  const buyQuantity = Math.max(1, inCart);

  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-30 space-y-2 border-t bg-white px-4 pt-3 pb-3 md:static md:space-y-3 md:border-0 md:bg-transparent md:p-0">
      {inCart > 0 ? (
        <p className="text-sm text-muted-foreground">
          {inCart} in your cart ·{" "}
          <Link href="/cart" className="font-semibold text-brand-blue underline-offset-2 hover:underline">
            View cart
          </Link>
        </p>
      ) : null}
      {max < 1 ? (
        <Button size="lg" variant="secondary" className="w-full" disabled>
          Out of stock
        </Button>
      ) : (
        <div className="flex items-center gap-2">
          <QuantityStepper
            size="lg"
            min={0}
            value={inCart}
            max={max}
            label={product.name}
            // setQuantity only changes lines that exist, so the first unit of a product is an add.
            onChange={(next) => trackCartChange(product, () => (inCart === 0 ? addItem(product.id, max, next) : setQuantity(product.id, next, max)))}
          />
          <Button
            size="lg"
            className="min-w-0 flex-1 px-3"
            onClick={() => {
              startBuyNow(product.id, buyQuantity);
              router.push("/buy");
            }}
          >
            <ShoppingBag className="hidden min-[340px]:block" aria-hidden />
            <span className="truncate">Buy Now · {formatINR(product.pricePaise * buyQuantity)}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
