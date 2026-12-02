import { useBuyNowStore } from "@/lib/stores/buy-now-store";
import { useCartStore } from "@/lib/stores/cart-store";
import { clearPendingCheckout, readPendingCheckout } from "./local-state";

/**
 * Forgets the stored checkout attempt once its order is finished. When the order was PLACED (payment verified by the
 * server) the basket it was for is emptied too; a cancelled or refunded order leaves the basket alone.
 */
export function settlePendingCheckout(orderNumber: string, placed: boolean): void {
  const pending = readPendingCheckout();
  if (placed && pending && (!pending.orderNumber || pending.orderNumber === orderNumber)) {
    if (pending.mode === "buy") useBuyNowStore.getState().clear();
    else useCartStore.getState().clear();
  }
  if (!pending || !pending.orderNumber || pending.orderNumber === orderNumber) clearPendingCheckout();
}
