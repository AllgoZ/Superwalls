import "server-only";
import { DEFAULT_DTDC, dtdcSettingsSchema, type DtdcSettings } from "@/lib/admin/schemas/dtdc";
import { formatDate } from "@/lib/formatters";
import { queryOne } from "../db";

/** A private `store_settings` row; both switches are off until the owner saves it. */
export async function readDtdcSettings(): Promise<DtdcSettings> {
  const row = await queryOne<{ value: unknown }>("select value from store_settings where key = 'dtdc'");
  return dtdcSettingsSchema.safeParse(row?.value).data ?? DEFAULT_DTDC;
}

/**
 * The consignment number and expected delivery for a customer message. Both stay null when unknown (the message is
 * then skipped rather than guessed), including before migration 0012 is applied.
 */
export async function shipmentMessageValues(orderId: string): Promise<{ trackingNumber: string | null; expectedDelivery: string | null }> {
  try {
    const shipment = await queryOne<{ tracking_number: string | null; expected_delivery: string | null; courier_expected_delivery: string | null }>(
      "select tracking_number, expected_delivery, courier_expected_delivery from shipments where order_id = $1 and state = 'booked'",
      [orderId],
    );
    if (!shipment?.tracking_number) return { trackingNumber: null, expectedDelivery: null };
    const courierDate = shipment.courier_expected_delivery ? formatDate(shipment.courier_expected_delivery) : null;
    const expectedDelivery = shipment.expected_delivery || courierDate || (await readDtdcSettings()).deliveryEstimate || null;
    return { trackingNumber: shipment.tracking_number, expectedDelivery };
  } catch {
    return { trackingNumber: null, expectedDelivery: null };
  }
}
