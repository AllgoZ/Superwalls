import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentAction } from "@/lib/checkout/contract";
import { InvalidSignatureError, type PaymentGateway, type VerifiedPaymentEvent } from "./types";

/** Razorpay Standard Checkout: Orders API on the server, `checkout.js` on `/pay/razorpay`, signed webhooks. */
export const RAZORPAY_ID = "razorpay";

const API_BASE = "https://api.razorpay.com/v1";
const REQUEST_TIMEOUT_MS = 10_000;
/** Minutes in which an authorised payment is captured automatically; later ones are not taken by themselves. */
const AUTO_CAPTURE_MINUTES = 60;

function env(name: string): string | null {
  return process.env[name]?.trim() || null;
}

function requireEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/**
 * Production fails closed: test keys would let anyone "pay" with test cards and receive a real order, and without
 * the webhook secret a customer who closes the tab after paying would never be recorded as paid.
 */
export function isRazorpayConfigured(): boolean {
  const keyId = env("RAZORPAY_KEY_ID");
  if (!keyId || !env("RAZORPAY_KEY_SECRET")) return false;
  if (process.env.NODE_ENV !== "production") return true;
  const ready = keyId.startsWith("rzp_live_") && Boolean(env("RAZORPAY_WEBHOOK_SECRET"));
  if (!ready) console.warn("[payments] Razorpay disabled: production needs a rzp_live_ key id and RAZORPAY_WEBHOOK_SECRET.");
  return ready;
}

/** Public by design: the browser needs it to open Razorpay's checkout. */
export function razorpayKeyId(): string {
  return requireEnv("RAZORPAY_KEY_ID");
}

interface RazorpayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method?: string;
  error_code?: string | null;
  error_description?: string | null;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const credentials = Buffer.from(`${requireEnv("RAZORPAY_KEY_ID")}:${requireEnv("RAZORPAY_KEY_SECRET")}`).toString("base64");
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { Authorization: `Basic ${credentials}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: { description?: string } }) | null;
  if (!response.ok || !data) {
    throw new Error(`Razorpay ${method} ${path} failed (${response.status}): ${data?.error?.description ?? "no details"}`);
  }
  return data;
}

function signatureMatches(payload: string, provided: string, secret: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(provided)) return false;
  const expected = createHmac("sha256", secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(provided, "hex"));
}

function payPage(providerOrderId: string, orderNumber: string): PaymentAction {
  return {
    kind: "redirect",
    url: `/pay/razorpay?o=${encodeURIComponent(providerOrderId)}&order=${encodeURIComponent(orderNumber)}`,
  };
}

function toEvent(
  eventId: string,
  eventType: string,
  payment: RazorpayPayment & { order_id: string },
  outcome: VerifiedPaymentEvent["outcome"],
): VerifiedPaymentEvent {
  return {
    eventId,
    eventType,
    providerOrderId: payment.order_id,
    providerPaymentId: payment.id,
    amountPaise: payment.amount,
    currency: payment.currency,
    outcome,
    reason: outcome === "paid" ? undefined : (payment.error_description ?? payment.error_code ?? "payment_failed"),
    // Only what is needed to audit the payment: the provider's payload also carries the customer's contact details.
    raw: {
      event: eventType,
      paymentId: payment.id,
      orderId: payment.order_id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method ?? null,
      errorCode: payment.error_code ?? null,
    },
  };
}

const fetchPayment = (paymentId: string) => call<RazorpayPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`);

/** Captures an authorised payment. Automatic capture may win the race, so a refusal is settled by re-reading. */
async function capture(payment: RazorpayPayment): Promise<RazorpayPayment> {
  try {
    return await call<RazorpayPayment>("POST", `/payments/${encodeURIComponent(payment.id)}/capture`, {
      amount: payment.amount,
      currency: payment.currency,
    });
  } catch (error) {
    const current = await fetchPayment(payment.id);
    if (current.status !== "captured") throw error;
    return current;
  }
}

export const razorpayGateway: PaymentGateway = {
  id: RAZORPAY_ID,
  label: "Razorpay",

  async createPaymentSession(request) {
    const order = await call<{ id: string }>("POST", "/orders", {
      amount: request.amountPaise,
      currency: request.currency,
      receipt: request.paymentId,
      notes: { order_number: request.orderNumber },
      payment: { capture: "automatic", capture_options: { automatic_expiry_period: AUTO_CAPTURE_MINUTES, refund_speed: "normal" } },
    });
    return { providerOrderId: order.id, action: payPage(order.id, request.orderNumber) };
  },

  async resumePaymentSession(providerOrderId, request) {
    return payPage(providerOrderId, request.orderNumber);
  },

  async verifyPayment({ providerOrderId, providerPaymentId, signature }) {
    if (!signatureMatches(`${providerOrderId}|${providerPaymentId}`, signature, requireEnv("RAZORPAY_KEY_SECRET"))) {
      throw new InvalidSignatureError();
    }
    // The signature proves the pairing; the amount and state come from Razorpay itself.
    let payment = await fetchPayment(providerPaymentId);
    if (payment.order_id !== providerOrderId) return null;
    if (payment.status === "authorized") payment = await capture(payment);
    if (payment.status !== "captured") return null;
    return toEvent(`verify:${payment.id}`, "payment.verified", { ...payment, order_id: providerOrderId }, "paid");
  },

  async handlePaymentWebhook(rawBody, headers) {
    const secret = env("RAZORPAY_WEBHOOK_SECRET");
    const signature = headers.get("x-razorpay-signature");
    if (!secret || !signature || !signatureMatches(rawBody, signature, secret)) throw new InvalidSignatureError();

    const body = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: RazorpayPayment } } };
    const type = body.event;
    const payment = body.payload?.payment?.entity;
    if (!type || !payment?.id || !payment.order_id) return null;

    let outcome: VerifiedPaymentEvent["outcome"];
    if ((type === "payment.captured" || type === "order.paid") && payment.status === "captured") outcome = "paid";
    else if (type === "payment.failed") outcome = "failed";
    else return null;

    // Built from the signed body (not the unsigned event-id header), so a replay cannot pose as a new event.
    return toEvent(`${type}:${payment.id}`, type, { ...payment, order_id: payment.order_id }, outcome);
  },

  async refundPayment() {
    throw new Error("Refunds are not enabled in the app yet. Issue them from the Razorpay dashboard.");
  },
};
