/** Names shared by the server and the admin screens. No secrets. */
export type WhatsAppNotificationType = "order_confirmed" | "order_shipped" | "out_for_delivery" | "order_delivered" | "order_cancelled";

export type WhatsAppStatus = "pending" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped";

export const WHATSAPP_TYPE_LABEL: Record<WhatsAppNotificationType, string> = {
  order_confirmed: "Order confirmed",
  order_shipped: "Order shipped",
  out_for_delivery: "Out for delivery",
  order_delivered: "Order delivered",
  order_cancelled: "Order cancelled",
};
