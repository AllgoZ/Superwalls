"use client";

import { useState, type FormEvent } from "react";
import { PackagePlus, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminCall } from "@/lib/admin/client";
import { trackingNumberSchema } from "@/lib/admin/schemas/dtdc";
import { PermissionGuard } from "./admin-provider";
import { useAdminAction } from "./use-admin-action";

interface Props {
  orderId: string;
  trackingNumber: string | null;
  expectedDelivery: string;
  canBook: boolean;
  /** A previous attempt exists, so booking again could create a second consignment. */
  retrying: boolean;
  canCheck: boolean;
  canCancel: boolean;
  canEditNumber: boolean;
  /** An open order without a number: show the box straight away. */
  startOpen: boolean;
}

export function DtdcActions({ orderId, trackingNumber, expectedDelivery, canBook, retrying, canCheck, canCancel, canEditNumber, startOpen }: Props) {
  const { run, busy } = useAdminAction();
  const [editing, setEditing] = useState(startOpen);
  const [number, setNumber] = useState(trackingNumber ?? "");
  const [expected, setExpected] = useState(expectedDelivery);

  async function book() {
    if (retrying && !window.confirm("Check the DTDC portal first: is there already a consignment for this order? Book a new one only if there isn't.")) return;
    const result = await run(() => adminCall<{ booked: boolean; error: string | null }>("orders.dtdcBook", { orderId }));
    if (!result) return;
    if (result.booked) toast.success("DTDC consignment booked");
    else toast.error(result.error ?? "DTDC didn't book the consignment.");
  }

  async function check() {
    const result = await run(() => adminCall<{ advanced: boolean; statusText: string | null; error: string | null }>("orders.dtdcCheck", { orderId }));
    if (!result) return;
    if (result.error) toast.error(result.error);
    else if (result.advanced) toast.success("Order updated from DTDC");
    else toast.info(result.statusText ? `DTDC says: ${result.statusText}. No change to the order.` : "No status from DTDC yet.");
  }

  async function cancel() {
    if (!window.confirm("Cancel this consignment with DTDC?")) return;
    await run(() => adminCall("orders.dtdcCancel", { orderId }), { success: "DTDC booking cancelled" });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = trackingNumberSchema.safeParse(number);
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? "Check the number.");
    const result = await run(() =>
      adminCall<{ check: { advanced: boolean; stage: string | null; statusText: string | null; error: string | null } | null; autoStatus: boolean }>(
        "orders.dtdcSetNumber",
        { orderId, trackingNumber: parsed.data, expectedDelivery: expected },
      ),
    );
    if (!result) return;
    setEditing(false);
    const { check: first, autoStatus } = result;
    if (first?.error) toast.warning(`Number saved. ${first.error}`);
    else if (first?.advanced) toast.success(`Number saved. Order updated to ${first.stage?.replace(/_/g, " ")}.`);
    else toast.success(first?.statusText ? `Number saved. DTDC says: ${first.statusText}.` : "Tracking number saved.");
    if (!autoStatus) toast.warning("Automatic updates are off. Turn them on in Settings → DTDC courier.");
  }

  return (
    <PermissionGuard permission="orders.update">
      <div className="mt-3 space-y-3 print:hidden">
        <div className="flex flex-wrap gap-2">
          {canBook ? (
            <Button size="sm" onClick={book} disabled={busy}>
              <PackagePlus aria-hidden /> {retrying ? "Book again" : "Book with DTDC"}
            </Button>
          ) : null}
          {canCheck ? (
            <Button size="sm" variant="outline" onClick={check} disabled={busy}>
              <RefreshCw aria-hidden /> Check DTDC status
            </Button>
          ) : null}
          {canCancel ? (
            <Button size="sm" variant="outline" onClick={cancel} disabled={busy}>
              <XCircle aria-hidden /> Cancel booking
            </Button>
          ) : null}
          {canEditNumber && !editing ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={busy}>
              {trackingNumber ? "Edit tracking number" : "Add tracking number"}
            </Button>
          ) : null}
        </div>
        {editing ? (
          <form onSubmit={save} className="space-y-2" noValidate>
            <div className="space-y-1">
              <Label htmlFor="dtdc-number" className="text-xs font-semibold">DTDC tracking (consignment) number</Label>
              <Input id="dtdc-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={30} className="h-9 font-mono text-sm" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dtdc-expected" className="text-xs font-semibold">Expected delivery (optional)</Label>
              <Input id="dtdc-expected" value={expected} onChange={(e) => setExpected(e.target.value)} maxLength={60} placeholder="For example: 12 Dec" className="h-9 text-sm" />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>Save and start tracking</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>Close</Button>
            </div>
          </form>
        ) : null}
      </div>
    </PermissionGuard>
  );
}
