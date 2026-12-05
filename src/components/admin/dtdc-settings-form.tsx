"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { adminCall } from "@/lib/admin/client";
import { dtdcSettingsSchema, type DtdcSettings } from "@/lib/admin/schemas/dtdc";
import { SectionCard } from "./table-card";
import { useAdminAction } from "./use-admin-action";

function Field({ id, label, value, onChange, hint, maxLength, inputMode }: {
  id: string; label: string; value: string; onChange: (value: string) => void; hint?: string; maxLength?: number; inputMode?: "numeric" | "decimal";
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold">{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} inputMode={inputMode} className="h-10 text-sm" />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const SWITCHES = [
  { key: "autoBook", label: "Book automatically", hint: "Creates a DTDC consignment as soon as a payment is verified." },
  { key: "autoStatus", label: "Update orders automatically", hint: "The scheduled check moves orders to shipped and delivered, which sends the WhatsApp messages." },
] as const;

export function DtdcSettingsForm({ initial }: { initial: DtdcSettings }) {
  const [v, setV] = useState(initial);
  const [parcel, setParcel] = useState(() => ({
    weightKg: String(initial.parcel.weightKg ?? ""),
    lengthCm: String(initial.parcel.lengthCm ?? ""),
    widthCm: String(initial.parcel.widthCm ?? ""),
    heightCm: String(initial.parcel.heightCm ?? ""),
  }));
  const [error, setError] = useState<string | null>(null);
  const { run, busy } = useAdminAction();
  const pickup = (key: keyof DtdcSettings["pickup"]) => (value: string) => setV({ ...v, pickup: { ...v.pickup, [key]: value } });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const number = (text: string) => (text.trim() ? Number(text) : null);
    const parsed = dtdcSettingsSchema.safeParse({
      ...v,
      parcel: { weightKg: number(parcel.weightKg), lengthCm: number(parcel.lengthCm), widthCm: number(parcel.widthCm), heightCm: number(parcel.heightCm) },
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Please check the form.");
    setError(null);
    await run(() => adminCall("settings.saveDtdc", parsed.data), { success: "DTDC settings saved" });
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <SectionCard title="Automation">
        <ul className="divide-y">
          {SWITCHES.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <p className="text-sm font-semibold text-ink">{row.label}</p>
                <p className="text-xs text-muted-foreground">{row.hint}</p>
              </div>
              <Switch checked={v[row.key]} onCheckedChange={(checked) => setV({ ...v, [row.key]: checked })} aria-label={row.label} />
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title="Customer message">
        <Field id="dt-estimate" label="Delivery estimate" value={v.deliveryEstimate} onChange={(deliveryEstimate) => setV({ ...v, deliveryEstimate })} maxLength={60}
          hint="Used in the “shipped” WhatsApp message when DTDC gives no date, for example: 3-5 business days. Empty = that message is not sent without a date." />
      </SectionCard>

      <SectionCard title="Pickup address" description="Sent to DTDC only if filled. Leave empty if DTDC already uses your account address.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="dt-name" label="Name" value={v.pickup.name} onChange={pickup("name")} maxLength={80} />
          <Field id="dt-phone" label="Phone" value={v.pickup.phone} onChange={pickup("phone")} maxLength={12} inputMode="numeric" />
          <Field id="dt-line1" label="Address line 1" value={v.pickup.line1} onChange={pickup("line1")} maxLength={200} />
          <Field id="dt-line2" label="Address line 2" value={v.pickup.line2} onChange={pickup("line2")} maxLength={200} />
          <Field id="dt-city" label="City" value={v.pickup.city} onChange={pickup("city")} maxLength={60} />
          <Field id="dt-state" label="State" value={v.pickup.state} onChange={pickup("state")} maxLength={60} />
          <Field id="dt-pin" label="PIN code" value={v.pickup.pincode} onChange={pickup("pincode")} maxLength={6} inputMode="numeric" />
        </div>
      </SectionCard>

      <SectionCard title="Booking details" description="Check these with DTDC. Weight and size are sent only if filled.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="dt-service" label="Service type" value={v.serviceType} onChange={(serviceType) => setV({ ...v, serviceType })} maxLength={60} />
          <Field id="dt-load" label="Load type" value={v.loadType} onChange={(loadType) => setV({ ...v, loadType })} maxLength={40} />
          <Field id="dt-commodity" label="Commodity ID" value={v.commodityId} onChange={(commodityId) => setV({ ...v, commodityId })} maxLength={20} />
          <Field id="dt-goods" label="Goods description" value={v.goodsDescription} onChange={(goodsDescription) => setV({ ...v, goodsDescription })} maxLength={100} hint="Empty = the product names of the order." />
          <Field id="dt-weight" label="Parcel weight (kg)" value={parcel.weightKg} onChange={(weightKg) => setParcel({ ...parcel, weightKg })} inputMode="decimal" />
          <Field id="dt-length" label="Length (cm)" value={parcel.lengthCm} onChange={(lengthCm) => setParcel({ ...parcel, lengthCm })} inputMode="decimal" />
          <Field id="dt-width" label="Width (cm)" value={parcel.widthCm} onChange={(widthCm) => setParcel({ ...parcel, widthCm })} inputMode="decimal" />
          <Field id="dt-height" label="Height (cm)" value={parcel.heightCm} onChange={(heightCm) => setParcel({ ...parcel, heightCm })} inputMode="decimal" />
        </div>
      </SectionCard>

      <div className="space-y-2">
        {error ? <p role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
        <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save DTDC settings"}</Button>
      </div>
    </form>
  );
}
