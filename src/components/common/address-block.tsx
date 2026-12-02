import type { AddressFields } from "@/lib/types";

export function AddressBlock({ address }: { address: AddressFields }) {
  return (
    <address className="text-sm leading-relaxed not-italic text-ink">
      {address.fullName ? <p className="font-semibold">{address.fullName}</p> : null}
      {address.line1 ? <p>{address.line1}</p> : null}
      <p>{[address.area, address.city].filter(Boolean).join(", ")}</p>
      <p>
        {address.state} – {address.pincode}
      </p>
      <p className="mt-1 text-muted-foreground">Mobile: +91 {address.mobile}</p>
      {address.instructions ? (
        <p className="mt-1 text-muted-foreground">Note: {address.instructions}</p>
      ) : null}
    </address>
  );
}
