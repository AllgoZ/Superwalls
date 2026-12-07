import "server-only";
import { after } from "next/server";
import { formatDate, formatINR } from "@/lib/formatters";
import type { WhatsAppNotificationType } from "@/lib/whatsapp/types";
import { query, queryOne } from "../db";
import { shipmentMessageValues } from "../dtdc/settings";
import { buildTemplateMessage, maskNumber, MissingValueError, sendMessage, toWhatsAppNumber, whatsappConfig, type TemplateValues, type WhatsAppConfig } from "./client";
import { WHATSAPP_TEMPLATES } from "./templates";

/** Minutes to wait after the 1st, 2nd, 3rd and 4th temporary failure; the 5th is final. */
const BACKOFF_MINUTES = [1, 5, 30, 120];

/** The admin switch (Settings → Notifications) that governs each message. */
const SWITCH: Record<WhatsAppNotificationType, "orderConfirmation" | "shippingUpdates" | "deliveryUpdates"> = {
  order_confirmed: "orderConfirmation",
  order_cancelled: "orderConfirmation",
  order_shipped: "shippingUpdates",
  out_for_delivery: "shippingUpdates",
  order_delivered: "deliveryUpdates",
};

interface Claimed {
  id: string;
  order_id: string;
  notification_type: WhatsAppNotificationType;
  phone: string;
  attempt_count: number;
}

/** Test numbers, normalised. Outside Vercel production nobody else is ever messaged. */
function testRecipients(): string[] {
  return (process.env.WHATSAPP_TEST_RECIPIENTS ?? "").split(",").flatMap((value) => toWhatsAppNumber(value) ?? []);
}

const isLiveSite = () => process.env.VERCEL_ENV === "production";

function log(event: string, details: Record<string, unknown>) {
  console.log(`[whatsapp] ${JSON.stringify({ event, ...details })}`);
}

const skip = (id: string, reason: string) =>
  query("update whatsapp_messages set status = 'skipped', error_code = null, error_message = $2 where id = $1", [id, reason]);

const fail = (id: string, code: string, message: string) =>
  query("update whatsapp_messages set status = 'failed', error_code = $2, error_message = $3 where id = $1", [id, code, message]);

async function valuesFor(orderId: string) {
  const order = await queryOne<{ order_number: string; customer_name: string; total_paise: string; order_status: string }>(
    "select order_number, customer_name, total_paise, order_status from orders where id = $1",
    [orderId],
  );
  if (!order) return null;
  const items = await query<{ name: string; quantity: number }>("select name, quantity from order_items where order_id = $1 order by name", [orderId]);
  const delivered = await queryOne<{ created_at: string }>("select created_at from order_status_events where order_id = $1 and status = 'delivered' order by id desc limit 1", [orderId]);
  const values: TemplateValues = {
    customerName: order.customer_name,
    orderNumber: order.order_number,
    orderAmount: formatINR(Number(order.total_paise)).replace(/^[^0-9]+/, ""),
    productSummary: items.map((item) => `${item.name} × ${item.quantity}`).join(", "),
    deliveredDate: delivered ? formatDate(delivered.created_at) : null,
    courierName: "DTDC",
    // Null until the order has a DTDC consignment; the shipped message is skipped until then.
    ...(await shipmentMessageValues(orderId)),
  };
  return { values, orderStatus: order.order_status };
}

async function deliver(config: WhatsAppConfig, row: Claimed, switches: Record<string, unknown>, allow: string[]) {
  const to = toWhatsAppNumber(row.phone);
  // Owner's choice: customers get confirmed, shipped and delivered. The trigger still queues this one.
  if (row.notification_type === "out_for_delivery") return void (await skip(row.id, "Out for delivery messages are not sent."));
  if (!to) return void (await fail(row.id, "INVALID_PHONE", "Not a valid Indian mobile number."));
  if (allow.length && !allow.includes(to)) return void (await skip(row.id, "Not in the test recipient list."));
  if (switches[SWITCH[row.notification_type]] !== true) return void (await skip(row.id, "Turned off in Settings → Notifications."));

  const spec = WHATSAPP_TEMPLATES[row.notification_type];
  if (!spec) return void (await skip(row.id, "No approved template is configured for this message."));

  const order = await valuesFor(row.order_id);
  if (!order) return void (await fail(row.id, "NO_ORDER", "Order not found."));
  if (order.orderStatus === "cancelled" && row.notification_type !== "order_cancelled") {
    return void (await skip(row.id, "The order was cancelled before this could be sent."));
  }

  let message;
  try {
    message = buildTemplateMessage(to, spec, order.values);
  } catch (error) {
    if (!(error instanceof MissingValueError)) throw error;
    return void (await skip(row.id, error.message));
  }

  const result = await sendMessage(config, message);
  if (result.ok) {
    await query(
      `update whatsapp_messages set status = 'sent', meta_message_id = $2, template_name = $3, sent_at = now(),
         error_code = null, error_message = null where id = $1 and status = 'sending'`,
      [row.id, result.messageId, spec.name],
    );
    log("sent", { type: row.notification_type, to: maskNumber(to), attempt: row.attempt_count });
    return;
  }

  const wait = result.retry ? BACKOFF_MINUTES[row.attempt_count - 1] : undefined;
  await query(
    `update whatsapp_messages set status = $2, template_name = $3, error_code = $4, error_message = $5,
       next_attempt_at = now() + make_interval(mins => $6) where id = $1 and status = 'sending'`,
    [row.id, wait ? "pending" : "failed", spec.name, result.code, result.message, wait ?? 0],
  );
  log("send_failed", { type: row.notification_type, to: maskNumber(to), code: result.code, attempt: row.attempt_count, retryInMinutes: wait ?? null });
}

/**
 * Sends the queued messages of one order, or every due message (`orderId` omitted, used by the cron route).
 * Never throws: a notification problem must not affect the order action that triggered it.
 */
export async function dispatchWhatsApp(orderId?: string): Promise<{ processed: number }> {
  const config = whatsappConfig();
  const allow = testRecipients();
  // Without a test list only the live site sends, so a local or preview server leaves the shared queue alone.
  if (!config || (!isLiveSite() && allow.length === 0)) return { processed: 0 };

  try {
    // A server that stopped mid-send leaves an unknown outcome: never resend it automatically.
    await query(
      `update whatsapp_messages set status = 'failed', error_code = 'UNKNOWN_OUTCOME',
         error_message = 'Sending was interrupted. It may have been sent: check before retrying.'
       where status = 'sending' and locked_at < now() - interval '5 minutes'`,
    );
    // Old news is not sent late.
    await query(
      `update whatsapp_messages set status = 'skipped', error_message = 'Older than 24 hours when it could be sent.'
       where status = 'pending' and queued_at < now() - interval '24 hours'`,
    );

    // Claiming with SKIP LOCKED means two concurrent events can never send the same row.
    // A local or preview server claims test numbers only; everything else stays for the live site.
    const claimed = await query<Claimed>(
      `update whatsapp_messages set status = 'sending', attempt_count = attempt_count + 1, locked_at = now()
       where id in (
         select id from whatsapp_messages
         where status = 'pending' and next_attempt_at <= now()
           and ($1::uuid is null or order_id = $1::uuid)
           and ($2::text[] is null or '91' || right(regexp_replace(phone, '\\D', '', 'g'), 10) = any($2::text[]))
         order by created_at limit 10 for update skip locked)
       returning id, order_id, notification_type, phone, attempt_count`,
      [orderId ?? null, isLiveSite() ? null : allow],
    );
    if (claimed.length === 0) return { processed: 0 };

    const settings = await queryOne<{ value: Record<string, unknown> }>("select value from store_settings where key = 'notifications'");
    for (const row of claimed) {
      try {
        await deliver(config, row, settings?.value ?? {}, allow);
      } catch (error) {
        log("error", { type: row.notification_type, message: error instanceof Error ? error.message : "unknown" });
        await fail(row.id, "INTERNAL", "Something went wrong while preparing the message.").catch(() => undefined);
      }
    }
    return { processed: claimed.length };
  } catch (error) {
    log("dispatch_error", { message: error instanceof Error ? error.message : "unknown" });
    return { processed: 0 };
  }
}

/** Sends after the response has gone out, so payments and admin actions never wait for WhatsApp. */
export function scheduleWhatsApp(orderId: string | undefined): void {
  if (!orderId || !whatsappConfig()) return;
  try {
    after(() => dispatchWhatsApp(orderId));
  } catch {
    // Outside a request there is nothing to schedule on: the row stays queued for the cron route.
  }
}
