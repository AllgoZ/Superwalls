import type { Order, OrderStatus, PaymentStatus } from "@/lib/types";

/**
 * Central place for order/payment status wording and ordering. Fulfilment status and payment
 * status are independent: an order is only ever "placed" once its payment is verified as paid.
 */

export type StatusTone = "neutral" | "info" | "progress" | "success" | "danger" | "warning";

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; tone: StatusTone }
> = {
  pending_payment: {
    label: "Awaiting payment",
    description: "We'll place your order as soon as the payment is confirmed.",
    tone: "warning",
  },
  placed: {
    label: "Order placed",
    description: "Payment confirmed. We've received your order.",
    tone: "info",
  },
  confirmed: {
    label: "Confirmed",
    description: "Your order has been confirmed.",
    tone: "info",
  },
  processing: {
    label: "Processing",
    description: "Your order is being prepared.",
    tone: "progress",
  },
  shipped: {
    label: "Shipped",
    description: "Your order is on its way to your city.",
    tone: "progress",
  },
  out_for_delivery: {
    label: "Out for delivery",
    description: "Your order will arrive today.",
    tone: "progress",
  },
  delivered: {
    label: "Delivered",
    description: "Your order has been delivered.",
    tone: "success",
  },
  cancelled: {
    label: "Cancelled",
    description: "This order was cancelled.",
    tone: "danger",
  },
};

/** The happy-path sequence shown in the timeline. `cancelled` is a terminal side branch. */
export const ORDER_TIMELINE: readonly OrderStatus[] = [
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered",
];

/**
 * The one rule for "this order is placed": the payment is verified as paid AND the order reached the fulfilment
 * timeline. A paid order that was cancelled afterwards (sold out while the customer paid) is NOT placed.
 */
export function isOrderPlaced(order: { status: OrderStatus; paymentStatus: PaymentStatus }): boolean {
  return order.paymentStatus === "paid" && ORDER_TIMELINE.includes(order.status);
}

/** The date line for an order. An unpaid attempt is never described as "placed". */
export function orderDateLabel(order: Pick<Order, "status" | "paymentStatus" | "placedAt" | "createdAt">): { label: string; at: string } {
  if (isOrderPlaced(order)) return { label: "Placed on", at: order.placedAt ?? order.createdAt };
  if (order.status === "pending_payment") return { label: "Payment pending since", at: order.createdAt };
  return { label: "Started on", at: order.createdAt };
}

/** Customer-facing explanation of where the order stands, including the paid-but-cancelled case. */
export function orderDescription(order: Pick<Order, "status" | "paymentStatus">): string {
  if (order.status === "cancelled" && order.paymentStatus === "paid") {
    return "We couldn't complete this order after your payment. It will be refunded in full.";
  }
  return ORDER_STATUS_META[order.status].description;
}

export function isOrderActive(status: OrderStatus): boolean {
  return status !== "delivered" && status !== "cancelled";
}

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: StatusTone }> = {
  pending: { label: "Payment pending", tone: "warning" },
  initiated: { label: "Payment in progress", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  failed: { label: "Payment failed", tone: "danger" },
  cancelled: { label: "Payment cancelled", tone: "danger" },
  refunded: { label: "Refunded", tone: "neutral" },
  partially_refunded: { label: "Partially refunded", tone: "neutral" },
};

/** Payment statuses from which the customer can try to pay again. */
export function canRetryPayment(order: { status: OrderStatus; paymentStatus: PaymentStatus }): boolean {
  return (
    order.status === "pending_payment" &&
    (order.paymentStatus === "failed" ||
      order.paymentStatus === "cancelled" ||
      order.paymentStatus === "pending" ||
      order.paymentStatus === "initiated")
  );
}

export const PAYMENT_METHOD_LABEL = "Online payment";
