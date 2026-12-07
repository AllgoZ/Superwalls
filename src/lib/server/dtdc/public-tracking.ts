import "server-only";
import { after } from "next/server";
import type { ShipmentStage, ShipmentTracking } from "@/lib/checkout/contract";
import { queryOne } from "../db";
import { dtdcCallsAllowed, dtdcConfig, trackConsignment } from "./client";
import { parseTracking, trackingEvents } from "./parse";
import { readDtdcSettings, shipmentMessageValues } from "./settings";
import { syncShipment } from "./shipments";

/** How far along an order or courier status is; anything not listed counts as 0 (paid, not shipped). */
const RANK: Record<string, number> = { shipped: 1, out_for_delivery: 2, delivered: 3 };
const stageOf = (rank: number): ShipmentStage => (rank >= 3 ? "delivered" : rank >= 1 ? "shipped" : "confirmed");

interface Row {
  id: string;
  order_number: string;
  order_status: string;
  tracking_number: string | null;
  tracking_response: string | null;
}

/** The last stored reply, if it is a whole one about this parcel (long replies are stored truncated). */
function storedReply(raw: string | null, trackingNumber: string): unknown {
  try {
    const body = JSON.parse(raw ?? "") as { reference_number?: unknown };
    return body?.reference_number === trackingNumber ? body : null;
  } catch {
    return null;
  }
}

/**
 * The public parcel lookup. DTDC is only asked about numbers saved on a paid order of this shop, so the lookup can't
 * be used to track other parcels with our key.
 */
export async function publicTracking(reference: string): Promise<ShipmentTracking | null> {
  const row = await queryOne<Row>(
    `select o.id, o.order_number, o.order_status, s.tracking_number, s.tracking_response
     from orders o
     left join shipments s on s.order_id = o.id and s.state = 'booked' and s.tracking_number is not null
     where o.paid_at is not null and (o.order_number = $1 or s.tracking_number = $1)
     limit 1`,
    [reference],
  );
  if (!row) return null;

  const base = { orderNumber: row.order_number, trackingNumber: row.tracking_number, expectedDelivery: null, needsAttention: false, live: true, events: [] };
  if (row.order_status === "cancelled") return { ...base, trackingNumber: null, stage: "cancelled" };

  const orderRank = RANK[row.order_status] ?? 0;
  if (!row.tracking_number) return { ...base, stage: stageOf(orderRank) };

  const config = dtdcConfig();
  const reply = config && dtdcCallsAllowed() ? await trackConsignment(config, row.tracking_number) : null;
  const live = Boolean(reply && reply.status >= 200 && reply.status < 300 && reply.body !== null);
  const body = live ? reply!.body : storedReply(row.tracking_response, row.tracking_number);
  const summary = parseTracking(body);
  const courierRank = summary.stage ? RANK[summary.stage] : 0;
  const stage = stageOf(Math.max(orderRank, courierRank));

  // The courier is ahead of the order: move it (and send the message) after answering, if the owner allows it.
  if (live && courierRank > orderRank && (await readDtdcSettings()).autoStatus) {
    after(() =>
      syncShipment(row.id).catch((error) => console.log(`[dtdc] ${JSON.stringify({ event: "public_sync_error", message: error instanceof Error ? error.message : "unknown" })}`)),
    );
  }

  return {
    ...base,
    stage,
    expectedDelivery: stage === "shipped" ? (await shipmentMessageValues(row.id)).expectedDelivery : null,
    needsAttention: summary.needsAttention,
    live,
    events: trackingEvents(body),
  };
}
