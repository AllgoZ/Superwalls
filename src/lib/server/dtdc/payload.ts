import "server-only";
import type { DtdcSettings } from "@/lib/admin/schemas/dtdc";

export interface BookingOrder {
  orderNumber: string;
  customerName: string;
  totalPaise: number;
  address: { fullName?: string; mobile?: string; line1?: string; area?: string; city?: string; state?: string; pincode?: string };
  items: { name: string; quantity: number }[];
}

/** Drops empty values: DTDC is only told what the shop actually knows. */
function filled(record: Record<string, string | null | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).filter((entry): entry is [string, string] => Boolean(entry[1])));
}

/**
 * The booking body for `consignment/softdata`. The field names follow community integrations of DTDC's (Shipsy)
 * API, not official documentation. No COD field is ever sent: orders here are already paid.
 */
export function buildBookingBody(customerCode: string, order: BookingOrder, settings: DtdcSettings) {
  const a = order.address;
  const { pickup, parcel } = settings;
  const origin = filled({
    name: pickup.name,
    phone: pickup.phone,
    address_line_1: pickup.line1,
    address_line_2: pickup.line2,
    city: pickup.city,
    state: pickup.state,
    pincode: pickup.pincode,
  });
  const dimensions = parcel.lengthCm && parcel.widthCm && parcel.heightCm;
  return {
    consignments: [
      {
        ...filled({
          customer_code: customerCode,
          customer_reference_number: order.orderNumber,
          service_type_id: settings.serviceType,
          load_type: settings.loadType,
          commodity_id: settings.commodityId,
          description: (settings.goodsDescription || order.items.map((i) => `${i.name} x ${i.quantity}`).join(", ")).slice(0, 100),
        }),
        num_pieces: "1",
        declared_value: String(order.totalPaise / 100),
        ...(parcel.weightKg ? { weight_unit: "kg", weight: String(parcel.weightKg) } : {}),
        ...(dimensions
          ? { dimension_unit: "cm", length: String(parcel.lengthCm), width: String(parcel.widthCm), height: String(parcel.heightCm) }
          : {}),
        ...(Object.keys(origin).length ? { origin_details: origin } : {}),
        destination_details: filled({
          name: a.fullName || order.customerName,
          phone: a.mobile,
          address_line_1: a.line1,
          address_line_2: a.area,
          city: a.city,
          state: a.state,
          pincode: a.pincode,
        }),
      },
    ],
  };
}
