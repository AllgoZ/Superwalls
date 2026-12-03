import { readStored, writeStored } from "@/lib/browser-storage";
import { getCartQuantity, useCartStore } from "@/lib/stores/cart-store";
import type { CartLine, Order, Paise, Product } from "@/lib/types";

/**
 * Shop events for Google Tag Manager, in GA4's ecommerce shape. They only describe what was bought: never put a name,
 * mobile number, address or tracking code in here, because every tag in the container can read it.
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

interface Item {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
}

// Analytics tools expect rupees; this is an output edge like formatting.
const rupees = (paise: Paise) => paise / 100;

const productItem = (product: Product, quantity: number): Item => ({ item_id: product.id, item_name: product.name, price: rupees(product.pricePaise), quantity });

function push(event: string, ecommerce: Record<string, unknown> & { items: Item[] }) {
  if (typeof window === "undefined") return;
  window.dataLayer ??= [];
  window.dataLayer.push({ ecommerce: null }); // stops the previous event's items from being merged into this one
  window.dataLayer.push({ event, ecommerce: { currency: "INR", ...ecommerce } });
}

function pushLines(event: string, lines: CartLine[], extra: Record<string, unknown> = {}) {
  push(event, {
    value: rupees(lines.reduce((sum, line) => sum + line.lineTotalPaise, 0)),
    ...extra,
    items: lines.map((line) => productItem(line.product, line.quantity)),
  });
}

export const trackViewItem = (product: Product) => push("view_item", { value: rupees(product.pricePaise), items: [productItem(product, 1)] });
export const trackViewCart = (lines: CartLine[]) => pushLines("view_cart", lines);
export const trackBeginCheckout = (lines: CartLine[]) => pushLines("begin_checkout", lines);
export const trackShippingInfo = (lines: CartLine[], coupon?: string) => pushLines("add_shipping_info", lines, { coupon });
export const trackPaymentInfo = (lines: CartLine[], coupon?: string) => pushLines("add_payment_info", lines, { coupon });

/** Runs a cart change and reports what really changed (the store clamps to stock). */
export function trackCartChange(product: Product, change: () => void) {
  const quantityNow = () => getCartQuantity(useCartStore.getState().items, product.id);
  const before = quantityNow();
  change();
  const delta = quantityNow() - before;
  if (delta === 0) return;
  const units = Math.abs(delta);
  push(delta > 0 ? "add_to_cart" : "remove_from_cart", { value: rupees(product.pricePaise * units), items: [productItem(product, units)] });
}

const PURCHASES_KEY = "sw-tracked-purchases";
const sentThisVisit = new Set<string>();

/** Call only for a placed order (`isOrderPlaced`). Sent once per order on this device, so a reload is not a second sale. */
export function trackPurchase(order: Order) {
  const stored = readStored<string[]>(PURCHASES_KEY, []);
  if (sentThisVisit.has(order.orderNumber) || stored.includes(order.orderNumber)) return;
  sentThisVisit.add(order.orderNumber);
  writeStored(PURCHASES_KEY, [...stored, order.orderNumber].slice(-20));
  push("purchase", {
    transaction_id: order.orderNumber,
    // GA4 convention: value is the goods after discount; delivery is reported separately.
    value: rupees(order.subtotalPaise - order.discountPaise),
    shipping: rupees(order.deliveryPaise),
    items: order.items.map((item) => ({ item_id: item.productId, item_name: item.name, price: rupees(item.unitPricePaise), quantity: item.quantity })),
  });
}
