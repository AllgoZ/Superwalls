import "server-only";
import type { DtdcSettings } from "@/lib/admin/schemas/dtdc";
import { queryOne } from "../../db";
import { dtdcCallsAllowed, dtdcConfig } from "../../dtdc/client";
import { readDtdcSettings } from "../../dtdc/settings";
import { assertCan, type AdminContext } from "../session";

export interface AdminShipment {
  state: "booking" | "booked" | "failed" | "cancelled";
  source: "api" | "manual";
  trackingNumber: string | null;
  expectedDelivery: string;
  courierExpectedDelivery: string | null;
  courierStatus: string | null;
  needsAttention: boolean;
  error: string | null;
  lastCheckedAt: string | null;
  /** DTDC's last reply as received, for diagnosing an unrecognised status. */
  lastReply: string | null;
}

export interface AdminShipmentView {
  shipment: AdminShipment | null;
  configured: boolean;
  callsAllowed: boolean;
  hasDeliveryEstimate: boolean;
}

/** Returns null when shipments can't be read (migration 0012 not applied yet), so the order page still renders. */
export async function getShipmentView(admin: AdminContext, orderId: string): Promise<AdminShipmentView | null> {
  assertCan(admin, "orders.read");
  try {
    const row = await queryOne<{
      state: AdminShipment["state"]; source: AdminShipment["source"]; tracking_number: string | null; expected_delivery: string | null;
      courier_expected_delivery: string | null; courier_status: string | null; needs_attention: boolean; error_message: string | null;
      last_checked_at: string | null; reply: string | null;
    }>(
      `select state, source, tracking_number, expected_delivery, courier_expected_delivery, courier_status, needs_attention,
         error_message, last_checked_at, coalesce(tracking_response, booking_response) as reply
       from shipments where order_id = $1`,
      [orderId],
    );
    return {
      shipment: row
        ? {
            state: row.state,
            source: row.source,
            trackingNumber: row.tracking_number,
            expectedDelivery: row.expected_delivery ?? "",
            courierExpectedDelivery: row.courier_expected_delivery,
            courierStatus: row.courier_status,
            needsAttention: row.needs_attention,
            error: row.error_message,
            lastCheckedAt: row.last_checked_at,
            lastReply: row.reply,
          }
        : null,
      configured: dtdcConfig() !== null,
      callsAllowed: dtdcCallsAllowed(),
      hasDeliveryEstimate: Boolean((await readDtdcSettings()).deliveryEstimate),
    };
  } catch {
    return null;
  }
}

export async function getDtdcSettingsForAdmin(admin: AdminContext): Promise<{ settings: DtdcSettings; configured: boolean; callsAllowed: boolean }> {
  assertCan(admin, "settings.manage");
  return { settings: await readDtdcSettings(), configured: dtdcConfig() !== null, callsAllowed: dtdcCallsAllowed() };
}
