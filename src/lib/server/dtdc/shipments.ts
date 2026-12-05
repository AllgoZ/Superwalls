import "server-only";
import { after } from "next/server";
import { query, queryOne } from "../db";
import { ApiError } from "../errors";
import { dispatchWhatsApp } from "../whatsapp/dispatch";
import { bookConsignment, cancelConsignment, dtdcCallsAllowed, dtdcConfig, trackConsignment, type DtdcConfig } from "./client";
import { accepted, bookedNumber, failureReason, parseTracking, type CourierStage } from "./parse";
import { buildBookingBody, type BookingOrder } from "./payload";
import { readDtdcSettings } from "./settings";

const UNCLEAR = "DTDC didn't give a clear answer, so the consignment may or may not exist. Check the DTDC portal before booking again.";
const BOOKABLE = ["placed", "confirmed", "processing"];

function log(event: string, details: Record<string, unknown>) {
  console.log(`[dtdc] ${JSON.stringify({ event, ...details })}`);
}

function requireDtdc(): DtdcConfig {
  const config = dtdcConfig();
  if (!config) throw new ApiError("CONFLICT", "DTDC isn't configured on the server (DTDC_API and DTDC_LOGIN_ID).");
  if (!dtdcCallsAllowed()) throw new ApiError("CONFLICT", "DTDC is only called from the live site.");
  return config;
}

interface OrderRow {
  order_number: string;
  customer_name: string;
  total_paise: string;
  address_snapshot: BookingOrder["address"];
  order_status: string;
  payment_status: string;
  payment_provider: string | null;
  recent: boolean;
}

async function readOrder(orderId: string): Promise<OrderRow> {
  const order = await queryOne<OrderRow>(
    `select order_number, customer_name, total_paise, address_snapshot, order_status, payment_status, payment_provider,
       coalesce(paid_at > now() - interval '24 hours', false) as recent
     from orders where id = $1`,
    [orderId],
  );
  if (!order) throw new ApiError("NOT_FOUND", "That order no longer exists.");
  return order;
}

const isBookable = (order: OrderRow) => order.payment_status === "paid" && BOOKABLE.includes(order.order_status) && order.payment_provider !== "sandbox";

export interface BookingResult {
  booked: boolean;
  trackingNumber: string | null;
  error: string | null;
}

/**
 * Creates the consignment. The row is claimed first, so two callers can't both book. `auto` never touches an
 * existing row: a failed or unclear attempt is only repeated by a person.
 */
export async function bookShipment(orderId: string, { auto }: { auto: boolean }): Promise<BookingResult | null> {
  const config = requireDtdc();
  const settings = await readDtdcSettings();
  const order = await readOrder(orderId);
  // Automatic booking is for fresh payments only: a late replay of an old payment event must not book anything.
  if (auto && (!settings.autoBook || !order.recent || !isBookable(order))) return null;
  if (!isBookable(order)) throw new ApiError("CONFLICT", "Only a paid order that hasn't shipped can be booked.");

  const claim = await queryOne<{ id: string }>(
    `insert into shipments (order_id, state, source) values ($1, 'booking', 'api')
     on conflict (order_id) ${
       auto
         ? "do nothing"
         : `do update set state = 'booking', source = 'api', tracking_number = null, booked_at = null, error_message = null,
              courier_status = null, courier_expected_delivery = null, needs_attention = false, tracking_response = null, last_checked_at = null
            where shipments.state in ('failed', 'cancelled') or (shipments.state = 'booking' and shipments.updated_at < now() - interval '5 minutes')`
     }
     returning id`,
    [orderId],
  );
  if (!claim) {
    if (auto) return null;
    throw new ApiError("CONFLICT", "This order already has a consignment or one is being booked.");
  }

  const items = await query<{ name: string; quantity: number }>("select name, quantity from order_items where order_id = $1 order by name", [orderId]);
  const reply = await bookConsignment(
    config,
    buildBookingBody(config.customerCode, { orderNumber: order.order_number, customerName: order.customer_name, totalPaise: Number(order.total_paise), address: order.address_snapshot, items }, settings),
  );
  const ok = reply.status >= 200 && reply.status < 300;
  const number = ok ? bookedNumber(reply.body) : null;

  if (number) {
    await query(
      "update shipments set state = 'booked', tracking_number = $2, booked_at = now(), booking_response = $3 where id = $1",
      [claim.id, number, reply.raw],
    );
    log("booked", { order: order.order_number, auto });
    return { booked: true, trackingNumber: number, error: null };
  }

  const reason = failureReason(reply.body);
  const error =
    reply.status === 0 || reply.status >= 500
      ? UNCLEAR
      : reason
        ? `DTDC refused: ${reason}`
        : ok
          ? "DTDC replied without a consignment number. Check the DTDC portal, then enter the number here."
          : `DTDC refused the booking (HTTP ${reply.status}).`;
  await query("update shipments set state = 'failed', error_message = $2, booking_response = $3 where id = $1", [claim.id, error, reply.raw]);
  log("booking_failed", { order: order.order_number, status: reply.status, auto });
  return { booked: false, trackingNumber: null, error };
}

/** After a verified payment, once the response has gone out. A courier problem never affects the order. */
export function scheduleDtdcBooking(orderId: string | undefined): void {
  if (!orderId || !dtdcConfig() || !dtdcCallsAllowed()) return;
  try {
    after(async () => {
      try {
        await bookShipment(orderId, { auto: true });
      } catch (error) {
        log("auto_booking_error", { message: error instanceof Error ? error.message : "unknown" });
      }
    });
  } catch {
    // Outside a request there is nothing to schedule on: staff can book from the order page.
  }
}

/** A number copied from the DTDC portal: booked there by hand, or to correct ours. Calls nothing. */
export async function setTrackingNumber(orderId: string, trackingNumber: string, expectedDelivery: string): Promise<void> {
  const order = await readOrder(orderId);
  if (order.payment_status !== "paid" || order.order_status === "cancelled" || order.order_status === "pending_payment") {
    throw new ApiError("CONFLICT", "Only a paid order can have a consignment number.");
  }
  const other = await queryOne("select 1 from shipments where tracking_number = $2 and order_id <> $1 and state <> 'cancelled'", [orderId, trackingNumber]);
  if (other) throw new ApiError("CONFLICT", "That consignment number is already on another order.");
  // A different number is a different parcel: what DTDC said about the old one is cleared.
  await query(
    `insert into shipments (order_id, state, source, tracking_number, booked_at, expected_delivery)
     values ($1, 'booked', 'manual', $2, now(), nullif($3, ''))
     on conflict (order_id) do update set
       state = 'booked', tracking_number = excluded.tracking_number, expected_delivery = excluded.expected_delivery, error_message = null,
       source = case when shipments.tracking_number = excluded.tracking_number then shipments.source else 'manual' end,
       booked_at = coalesce(shipments.booked_at, now()),
       courier_status = case when shipments.tracking_number = excluded.tracking_number then shipments.courier_status end,
       courier_expected_delivery = case when shipments.tracking_number = excluded.tracking_number then shipments.courier_expected_delivery end,
       needs_attention = false, last_checked_at = null`,
    [orderId, trackingNumber, expectedDelivery],
  );
}

export interface SyncResult {
  stage: CourierStage | null;
  statusText: string | null;
  advanced: boolean;
  error: string | null;
}

/** Asks DTDC about one shipment, records the answer and moves the order if the answer is one we recognise. */
export async function syncShipment(orderId: string): Promise<SyncResult> {
  const config = requireDtdc();
  const shipment = await queryOne<{ tracking_number: string }>(
    "select tracking_number from shipments where order_id = $1 and state = 'booked' and tracking_number is not null",
    [orderId],
  );
  if (!shipment) throw new ApiError("CONFLICT", "This order has no consignment number yet.");

  const reply = await trackConsignment(config, shipment.tracking_number);
  if (reply.status < 200 || reply.status >= 300 || reply.body === null) {
    const reason = failureReason(reply.body);
    const error = reply.status === 0 ? "DTDC didn't respond. Try again shortly." : `DTDC: ${reason ?? `no tracking information (HTTP ${reply.status})`}`;
    await query("update shipments set last_checked_at = now(), error_message = $2, tracking_response = $3 where order_id = $1", [orderId, error, reply.raw]);
    return { stage: null, statusText: null, advanced: false, error };
  }

  const summary = parseTracking(reply.body);
  await query(
    `update shipments set last_checked_at = now(), error_message = null, tracking_response = $2, courier_status = $3,
       needs_attention = $4, courier_expected_delivery = coalesce($5, courier_expected_delivery) where order_id = $1`,
    [orderId, reply.raw, summary.statusText, summary.needsAttention, summary.expectedDelivery],
  );

  let advanced = false;
  if (summary.stage) {
    const row = await queryOne<{ r: { advanced: boolean } }>("select public.advance_order_from_courier($1::uuid, $2::text) as r", [orderId, summary.stage]);
    advanced = row?.r.advanced === true;
    if (advanced) {
      log("advanced", { stage: summary.stage });
      await dispatchWhatsApp(orderId);
    }
  }
  return { stage: summary.stage, statusText: summary.statusText, advanced, error: null };
}

/** Every open shipment not checked in the last 15 minutes. Used by the cron route; never throws for one parcel. */
export async function syncDueShipments(): Promise<{ checked: number; advanced: number; skipped?: string }> {
  if (!dtdcConfig() || !dtdcCallsAllowed()) return { checked: 0, advanced: 0, skipped: "DTDC is not configured for this environment." };
  if (!(await readDtdcSettings()).autoStatus) return { checked: 0, advanced: 0, skipped: "Automatic status updates are off." };

  const due = await query<{ order_id: string }>(
    `select s.order_id from shipments s join orders o on o.id = s.order_id
     where s.state = 'booked' and s.tracking_number is not null and o.payment_status = 'paid'
       and o.order_status not in ('delivered', 'cancelled')
       and (s.last_checked_at is null or s.last_checked_at < now() - interval '15 minutes')
     order by s.last_checked_at nulls first limit 25`,
  );
  const deadline = Date.now() + 45_000;
  let checked = 0;
  let advanced = 0;
  for (const { order_id } of due) {
    if (Date.now() > deadline) break;
    try {
      if ((await syncShipment(order_id)).advanced) advanced += 1;
      checked += 1;
    } catch (error) {
      log("sync_error", { message: error instanceof Error ? error.message : "unknown" });
    }
  }
  return { checked, advanced };
}

/** Cancels a consignment we booked, while the parcel hasn't left. */
export async function cancelShipment(orderId: string): Promise<void> {
  const config = requireDtdc();
  const order = await readOrder(orderId);
  const shipment = await queryOne<{ tracking_number: string }>(
    "select tracking_number from shipments where order_id = $1 and state = 'booked' and source = 'api'",
    [orderId],
  );
  if (!shipment) throw new ApiError("CONFLICT", "There is no booking made from this site to cancel. Use the DTDC portal.");
  if (["shipped", "out_for_delivery", "delivered"].includes(order.order_status)) {
    throw new ApiError("CONFLICT", "The parcel has already shipped. Contact DTDC.");
  }
  const reply = await cancelConsignment(config, shipment.tracking_number);
  if (reply.status < 200 || reply.status >= 300 || !accepted(reply.body)) {
    const reason = failureReason(reply.body);
    await query("update shipments set booking_response = $2 where order_id = $1", [orderId, reply.raw]);
    throw new ApiError("CONFLICT", `DTDC didn't confirm the cancellation${reason ? `: ${reason}` : ""}. Check the DTDC portal.`);
  }
  await query("update shipments set state = 'cancelled', error_message = null, booking_response = $2 where order_id = $1", [orderId, reply.raw]);
}
