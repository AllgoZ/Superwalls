import { z } from "zod";
import { checkoutAddressSchema } from "@/lib/validation/schemas";

/**
 * Request / response contract shared by the checkout UI and the route handlers.
 * Deliberately has no prices, totals, payment status or ownership: the server decides all of them.
 */

export const ORDER_NUMBER_REGEX = /^SW-\d{6}-\d{3,}$/;

export const checkoutRequestSchema = z.object({
  /** Client-generated; the same key always resolves to the same order. */
  idempotencyKey: z.string().min(16).max(128),
  /** Optional: guests are identified by their mobile number; signed-in customers always use their account email. */
  email: z.email("Enter a valid email address").max(254).optional(),
  address: checkoutAddressSchema,
  /** Optional coupon code. The server re-validates it and computes the discount; the browser never sends an amount. */
  couponCode: z.string().trim().max(24).optional(),
  /** The customer's consent to WhatsApp order updates. Absent means no. */
  whatsappOptIn: z.boolean().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(100),
        quantity: z.number().int().min(1).max(100),
      }),
    )
    .min(1)
    .max(50),
});
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

export const retryPaymentRequestSchema = z.object({
  orderNumber: z.string().regex(ORDER_NUMBER_REGEX),
  /** Guest access token. Omit when signed in (the bearer token identifies the owner). */
  token: z.string().min(20).max(100).optional(),
});
export type RetryPaymentRequest = z.infer<typeof retryPaymentRequestSchema>;

export const trackOrderRequestSchema = z.object({
  orderNumber: z.string().regex(ORDER_NUMBER_REGEX),
  token: z.string().min(20).max(100),
});
export type TrackOrderRequest = z.infer<typeof trackOrderRequestSchema>;

/** Public parcel lookup: an order number, or the courier's tracking number (6 to 30 letters and digits). */
export const trackShipmentRequestSchema = z.object({
  reference: z
    .string()
    .max(60)
    .transform((value) => value.replace(/\s+/g, "").toUpperCase())
    .refine((value) => ORDER_NUMBER_REGEX.test(value) || /^[A-Z0-9]{6,30}$/.test(value), "Enter your order number or tracking number."),
});

export type ShipmentStage = "confirmed" | "shipped" | "delivered" | "cancelled";

/** What anyone holding an order or tracking number may see: no name, phone, address, items or amount. */
export interface ShipmentTracking {
  orderNumber: string;
  trackingNumber: string | null;
  stage: ShipmentStage;
  expectedDelivery: string | null;
  needsAttention: boolean;
  /** False when DTDC couldn't be asked just now, so `events` may be old or empty. */
  live: boolean;
  events: { label: string; location: string | null; at: string | null }[];
}

export const claimOrdersRequestSchema = z.object({
  tokens: z.array(z.string().min(20).max(100)).max(25),
});

export const verifyPaymentRequestSchema = z.object({
  provider: z.string().min(1).max(40),
  providerOrderId: z.string().min(1).max(200),
  providerPaymentId: z.string().min(1).max(200),
  signature: z.string().min(1).max(500),
});

export const razorpaySessionRequestSchema = z.object({
  providerOrderId: z.string().regex(/^order_[A-Za-z0-9]{1,60}$/),
  /** Guest access token. Only used to decide whether contact details may be prefilled. */
  token: z.string().min(20).max(100).optional(),
});

/** What the Razorpay pay page needs to open the checkout. The amount is the server's; the key id is public. */
export interface RazorpaySessionResponse {
  keyId: string;
  providerOrderId: string;
  orderNumber: string;
  amountPaise: number;
  currency: string;
  /** False once the order is paid or cancelled: the page then goes straight to the status screen. */
  payable: boolean;
  /** Only for the order's owner (signed in, or holding the guest token). */
  prefill?: { name: string; email?: string; contact: string };
}

/** What the browser must do next to take the customer's payment. */
export type PaymentAction = { kind: "redirect"; url: string };

export interface PaymentSessionInfo {
  provider: string;
  action: PaymentAction;
}

export interface CheckoutResponse {
  orderId: string;
  orderNumber: string;
  totalPaise: number;
  /** Returned exactly once, on first creation of a guest order. Only its hash is stored. */
  guestToken?: string;
  payment: PaymentSessionInfo;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

/** Shape returned by `order_json()` in the database; the single order payload for guests. */
export interface OrderPayload {
  id: string;
  orderNumber: string;
  customerType: "registered" | "guest";
  createdAt: string;
  placedAt: string | null;
  orderStatus: string;
  paymentStatus: string;
  subtotalPaise: number;
  discountPaise: number;
  deliveryPaise: number;
  totalPaise: number;
  customerName: string;
  address: import("@/lib/types").AddressFields;
  items: {
    productId: string;
    name: string;
    imageSrc: string | null;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
  }[];
  events: { status: string; at: string }[];
}
