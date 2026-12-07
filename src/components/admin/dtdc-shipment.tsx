import { formatDateTime } from "@/lib/formatters/date";
import { getShipmentView } from "@/lib/server/admin/queries/dtdc";
import type { AdminContext } from "@/lib/server/admin/session";
import { AdminBadge } from "./admin-badge";
import { DtdcActions } from "./dtdc-actions";
import { SectionCard } from "./table-card";

const STATE = {
  booking: { label: "Booking", tone: "neutral" },
  booked: { label: "Booked", tone: "info" },
  failed: { label: "Not booked", tone: "danger" },
  cancelled: { label: "Booking cancelled", tone: "neutral" },
} as const;

/** The DTDC consignment of one order, for the admin order page. */
export async function DtdcShipment({ admin, orderId, orderStatus, paymentStatus }: { admin: AdminContext; orderId: string; orderStatus: string; paymentStatus: string }) {
  const view = await getShipmentView(admin, orderId);
  if (!view) {
    return (
      <SectionCard title="DTDC shipment">
        <p className="text-sm text-muted-foreground">DTDC isn&apos;t set up in the database yet.</p>
      </SectionCard>
    );
  }

  const { shipment, configured, callsAllowed, hasDeliveryEstimate } = view;
  const live = configured && callsAllowed;
  const paid = paymentStatus === "paid";
  const unshipped = ["placed", "confirmed", "processing"].includes(orderStatus);
  const finished = orderStatus === "delivered" || orderStatus === "cancelled";
  const booked = shipment?.state === "booked";

  return (
    <SectionCard title="DTDC shipment">
      {shipment ? (
        <div className="space-y-1 text-sm">
          <p className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold break-all text-ink">{shipment.trackingNumber ?? "No number"}</span>
            <AdminBadge tone={STATE[shipment.state].tone}>{STATE[shipment.state].label}</AdminBadge>
          </p>
          {shipment.courierStatus ? (
            <p>
              DTDC status: <span className="font-semibold text-ink">{shipment.courierStatus}</span>
            </p>
          ) : null}
          {shipment.lastCheckedAt ? <p className="text-xs text-muted-foreground">Checked {formatDateTime(shipment.lastCheckedAt)}</p> : null}
          {shipment.expectedDelivery || shipment.courierExpectedDelivery ? (
            <p className="text-xs text-muted-foreground">Expected delivery: {shipment.expectedDelivery || shipment.courierExpectedDelivery}</p>
          ) : null}
          {shipment.error ? <p className="text-xs font-medium text-danger">{shipment.error}</p> : null}
          {shipment.needsAttention ? <p className="text-xs font-medium text-danger">DTDC reports a problem with this parcel. Check the DTDC portal.</p> : null}
          {booked && orderStatus === "cancelled" ? (
            <p className="text-xs font-medium text-danger">The order is cancelled but this consignment is still booked. Cancel it with DTDC.</p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No consignment yet.</p>
      )}

      {!configured ? (
        <p className="mt-2 text-xs text-muted-foreground">Booking needs the DTDC keys on the server. A number can still be entered.</p>
      ) : !callsAllowed ? (
        <p className="mt-2 text-xs text-muted-foreground">DTDC is only called from the live site.</p>
      ) : null}
      {booked && !finished && !hasDeliveryEstimate && !shipment.expectedDelivery && !shipment.courierExpectedDelivery ? (
        <p className="mt-2 text-xs text-danger">The &quot;shipped&quot; WhatsApp message needs an expected delivery. Add one here or in Settings → DTDC.</p>
      ) : null}

      <DtdcActions
        orderId={orderId}
        trackingNumber={shipment?.trackingNumber ?? null}
        expectedDelivery={shipment?.expectedDelivery ?? ""}
        canBook={live && paid && unshipped && !booked}
        retrying={Boolean(shipment)}
        canCheck={live && booked && !finished}
        canCancel={live && booked && shipment.source === "api" && (unshipped || orderStatus === "cancelled")}
        canEditNumber={paid && orderStatus !== "cancelled" && orderStatus !== "pending_payment"}
        startOpen={paid && !finished && orderStatus !== "pending_payment" && !shipment?.trackingNumber}
      />

      {shipment?.lastReply ? (
        <details className="mt-3 text-xs text-muted-foreground print:hidden">
          <summary className="cursor-pointer">Last reply from DTDC</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-muted p-2 break-all whitespace-pre-wrap">{shipment.lastReply}</pre>
        </details>
      ) : null}
    </SectionCard>
  );
}
