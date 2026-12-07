"use client";

import { useState, type FormEvent } from "react";
import { Check, Loader2, RefreshCw, Search } from "lucide-react";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackShipmentRequestSchema, type ShipmentTracking } from "@/lib/checkout/contract";
import { formatDateTime } from "@/lib/formatters/date";
import { trackShipment } from "@/lib/services/checkout";
import { toErrorMessage } from "@/lib/services/errors";
import { cn } from "@/lib/utils";

const STEPS = [
  { stage: "confirmed", label: "Confirmed" },
  { stage: "shipped", label: "Shipped" },
  { stage: "delivered", label: "Delivered" },
] as const;

function Progress({ stage }: { stage: ShipmentTracking["stage"] }) {
  const current = STEPS.findIndex((step) => step.stage === stage);
  return (
    <ol className="flex" aria-label="Order progress">
      {STEPS.map((step, index) => {
        const done = index <= current;
        return (
          <li key={step.stage} className="relative flex flex-1 flex-col items-center gap-1.5 text-center" aria-current={index === current ? "step" : undefined}>
            {index > 0 ? <span aria-hidden className={cn("absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2", done ? "bg-brand-blue" : "bg-border")} /> : null}
            <span className={cn("relative z-10 grid size-7 place-items-center rounded-full border-2 text-xs font-bold", done ? "border-brand-blue bg-brand-blue text-white" : "border-border bg-white text-muted-foreground")}>
              {done ? <Check className="size-4" aria-hidden /> : index + 1}
            </span>
            <span className={cn("text-xs font-semibold", done ? "text-ink" : "text-muted-foreground")}>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Result({ tracking }: { tracking: ShipmentTracking }) {
  return (
    <div className="space-y-4 rounded-2xl border bg-white p-4" aria-live="polite">
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Order number</dt>
          <dd className="font-bold break-all text-ink">{tracking.orderNumber}</dd>
        </div>
        {tracking.trackingNumber ? (
          <div>
            <dt className="text-xs text-muted-foreground">DTDC tracking number</dt>
            <dd className="font-mono font-bold break-all text-ink">{tracking.trackingNumber}</dd>
          </div>
        ) : null}
      </dl>

      {tracking.stage === "cancelled" ? (
        <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">This order was cancelled.</p>
      ) : (
        <Progress stage={tracking.stage} />
      )}

      {tracking.expectedDelivery ? (
        <p className="text-sm text-ink">
          Expected delivery: <span className="font-semibold">{tracking.expectedDelivery}</span>
        </p>
      ) : null}
      {tracking.needsAttention ? (
        <p className="rounded-xl bg-brand-yellow-soft px-3 py-2.5 text-sm text-[#7a5b00]">DTDC reports a problem or delay with this parcel. Please contact us.</p>
      ) : null}

      {tracking.events.length > 0 ? (
        <section>
          <h3 className="mb-2 text-sm font-bold text-ink">Parcel journey</h3>
          <ol className="space-y-3 border-l-2 border-border pl-4">
            {tracking.events.map((event, index) => (
              <li key={`${event.at}-${index}`} className="relative">
                <span aria-hidden className={cn("absolute top-1.5 -left-[1.3rem] size-2 rounded-full", index === 0 ? "bg-brand-blue" : "bg-border")} />
                <p className="text-sm font-semibold break-words text-ink">{event.label}</p>
                <p className="text-xs text-muted-foreground">{[event.location, event.at ? formatDateTime(event.at) : null].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : tracking.trackingNumber && !tracking.live ? (
        <p className="text-sm text-muted-foreground">Courier details aren&apos;t available right now. Please try again later.</p>
      ) : !tracking.trackingNumber && tracking.stage === "confirmed" ? (
        <p className="text-sm text-muted-foreground">Your order is confirmed. The tracking number appears here once it is handed to DTDC.</p>
      ) : null}
    </div>
  );
}

/** Public lookup by order number or DTDC tracking number. The private-link lookup is `TrackOrder`. */
export function ShipmentLookup() {
  const [reference, setReference] = useState("");
  const [tracking, setTracking] = useState<ShipmentTracking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookup(value: string) {
    setBusy(true);
    setError(null);
    try {
      setTracking(await trackShipment(value));
    } catch (caught) {
      setTracking(null);
      setError(toErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = trackShipmentRequestSchema.safeParse({ reference });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the number.");
    void lookup(parsed.data.reference);
  }

  return (
    <div className="space-y-4">
      <form noValidate onSubmit={submit} className="space-y-4 rounded-2xl border bg-white p-4">
        <FormField id="shipment-reference" label="Order number or tracking number" hint="For example SW-261207-1012, or your DTDC tracking number">
          {(control) => (
            <Input {...control} value={reference} onChange={(event) => setReference(event.target.value)} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          )}
        </FormField>
        {error ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={!reference.trim() || busy} aria-busy={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
          Track parcel
        </Button>
      </form>

      {tracking ? (
        <>
          <Result tracking={tracking} />
          <Button variant="outline" size="lg" className="w-full" onClick={() => lookup(tracking.trackingNumber ?? tracking.orderNumber)} disabled={busy}>
            <RefreshCw aria-hidden /> Refresh status
          </Button>
        </>
      ) : null}
    </div>
  );
}
