import "server-only";
import type { WhatsAppNotificationType } from "@/lib/whatsapp/types";

/**
 * What the shop can put into a template variable. `orderAmount` is the number only ("1,499"): the templates write ₹
 * themselves. `trackingNumber` and `expectedDelivery` come from the order's DTDC shipment.
 */
export type TemplateValue =
  | "customerName"
  | "orderNumber"
  | "orderAmount"
  | "productSummary"
  | "deliveredDate"
  | "courierName"
  | "trackingNumber"
  | "expectedDelivery";

/** A positional variable ({{1}}, {{2}}…) is just the value; a named one ({{name}}) also names the parameter. */
export type TemplateParameter = TemplateValue | { name: string; value: TemplateValue };

export interface TemplateSpec {
  /** Exactly as approved in WhatsApp Manager. */
  name: string;
  /** The approved language code, for example `en` or `en_US`. */
  language: string;
  header?: TemplateParameter[];
  /** In the order the variables appear in the approved body. */
  body: TemplateParameter[];
  /** Only for URL buttons with a variable: the button's position (0 first) and the value for the end of its link. */
  urlButtons?: { index: number; value: TemplateValue }[];
}

/**
 * The templates in the WhatsApp Business Account, one per notification; headers and buttons there are fixed text.
 * A missing entry is never guessed: its messages are logged as skipped. Check names, languages, variables and
 * approval status with `npm run whatsapp:check`.
 */
export const WHATSAPP_TEMPLATES: Partial<Record<WhatsAppNotificationType, TemplateSpec>> = {
  order_confirmed: {
    name: "order_confirmed",
    language: "en",
    body: [
      { name: "name", value: "customerName" },
      { name: "text1", value: "orderNumber" },
      { name: "text2", value: "productSummary" },
      { name: "text4", value: "orderAmount" },
    ],
  },
  order_shipped: {
    name: "order_shipped",
    language: "en",
    body: [
      { name: "text1", value: "orderNumber" },
      { name: "text2", value: "courierName" },
      { name: "text3", value: "trackingNumber" },
      { name: "text4", value: "expectedDelivery" },
    ],
  },
  out_for_delivery: {
    name: "order_out_for_delivery",
    language: "en",
    body: [
      { name: "name", value: "customerName" },
      { name: "text1", value: "orderNumber" },
      { name: "text2", value: "productSummary" },
    ],
  },
  order_delivered: {
    name: "order_delivered",
    language: "en",
    body: [
      { name: "name", value: "customerName" },
      { name: "text", value: "orderNumber" },
      { name: "text2", value: "productSummary" },
      { name: "date", value: "deliveredDate" },
    ],
  },
  order_cancelled: {
    name: "order_cancelled",
    language: "en",
    body: [
      { name: "name", value: "customerName" },
      { name: "text1", value: "orderNumber" },
      { name: "text2", value: "productSummary" },
    ],
  },
};
