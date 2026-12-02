import { razorpaySessionRequestSchema, type RazorpaySessionResponse } from "@/lib/checkout/contract";
import { getAuthUser } from "@/lib/server/auth";
import { authorizeOrderAccess } from "@/lib/server/checkout";
import { queryOne } from "@/lib/server/db";
import { ApiError } from "@/lib/server/errors";
import { clientIp, enforceRateLimit, handle, json, readJson } from "@/lib/server/http";
import { getGatewayById } from "@/lib/server/payments";
import { FALLBACK_CUSTOMER_NAME, isPlaceholderEmail } from "@/lib/guest-identity";
import { RAZORPAY_ID, razorpayKeyId } from "@/lib/server/payments/razorpay";

/** Contact details are personal: an unproven caller can still pay, but gets no prefill. */
async function isOrderOwner(request: Request, orderNumber: string, token: string | undefined): Promise<boolean> {
  try {
    await authorizeOrderAccess(orderNumber, await getAuthUser(request), token);
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

/** Details for the `/pay/razorpay` page (404 unless Razorpay is the configured gateway). Changes nothing. */
export function POST(request: Request) {
  return handle(async () => {
    if (!getGatewayById(RAZORPAY_ID)) throw new ApiError("NOT_FOUND", "Not found.");
    await enforceRateLimit("pay-session-ip", clientIp(request), 60, 600);
    const body = await readJson(request, razorpaySessionRequestSchema, 4_000);

    const row = await queryOne<{
      amount: string;
      currency: string;
      order_number: string;
      order_status: string;
      payment_status: string;
      customer_name: string;
      customer_email: string;
      customer_phone: string;
    }>(
      `select p.amount, p.currency, o.order_number, o.order_status, o.payment_status,
              o.customer_name, o.customer_email, o.customer_phone
         from payments p join orders o on o.id = p.order_id
        where p.provider = $1 and p.provider_order_id = $2`,
      [RAZORPAY_ID, body.providerOrderId],
    );
    if (!row) throw new ApiError("NOT_FOUND", "Payment session not found.");

    const owner = await isOrderOwner(request, row.order_number, body.token);
    const response: RazorpaySessionResponse = {
      keyId: razorpayKeyId(),
      providerOrderId: body.providerOrderId,
      orderNumber: row.order_number,
      amountPaise: Number(row.amount),
      currency: row.currency,
      payable: row.order_status === "pending_payment" && row.payment_status !== "paid",
      // Checkout validates mobiles as 10-digit Indian numbers; Razorpay expects the country code.
      prefill: owner
        ? {
            name: row.customer_name === FALLBACK_CUSTOMER_NAME ? "" : row.customer_name,
            email: isPlaceholderEmail(row.customer_email) ? undefined : row.customer_email,
            contact: `+91${row.customer_phone}`,
          }
        : undefined,
    };
    return json(response);
  });
}
