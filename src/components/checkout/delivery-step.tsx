"use client";

import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import type { Address } from "@/lib/types";
import { cn } from "@/lib/utils";
import { checkoutAddressSchema, type CheckoutAddressValues } from "@/lib/validation/schemas";
import { CheckoutAddressFields } from "./checkout-address-fields";

export const EMPTY_ADDRESS: CheckoutAddressValues = {
  fullName: "",
  mobile: "",
  line1: "",
  area: "",
  city: "",
  state: "Tamil Nadu",
  pincode: "",
  instructions: "",
};

interface DeliveryStepProps {
  initialValues: CheckoutAddressValues;
  signedIn: boolean;
  savedAddresses: Address[];
  /** Path to return to after logging in from checkout. */
  loginNext: string;
  onSubmit: (values: CheckoutAddressValues) => void;
}

/** A saved address fills the form; its area and instructions are not shown but still travel with the order. */
function addressToValues(address: Address): CheckoutAddressValues {
  return {
    fullName: address.fullName,
    mobile: address.mobile,
    line1: address.line1,
    area: address.area,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    instructions: address.instructions ?? "",
  };
}

export function DeliveryStep({ initialValues, signedIn, savedAddresses, loginNext, onSubmit }: DeliveryStepProps) {
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<CheckoutAddressValues>({
    resolver: zodResolver(checkoutAddressSchema),
    defaultValues: initialValues,
    mode: "onTouched",
  });

  const current = useWatch({ control }) as Partial<CheckoutAddressValues>;
  const selectedId = savedAddresses.find(
    (address) => address.line1 === current.line1 && address.pincode === current.pincode && address.mobile === current.mobile,
  )?.id;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5" aria-label="Delivery details">
      {signedIn ? null : (
        <p className="text-sm text-muted-foreground">
          Have an account?{" "}
          <Link href={`/login?next=${encodeURIComponent(loginNext)}`} className="font-semibold text-brand-blue underline">
            Log in
          </Link>{" "}
          for saved details.
        </p>
      )}

      {signedIn && savedAddresses.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Saved addresses</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {savedAddresses.map((address) => {
              const selected = address.id === selectedId;
              return (
                <button
                  key={address.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => reset(addressToValues(address))}
                  className={cn(
                    "flex min-h-14 items-start gap-2.5 rounded-xl border p-3 text-left transition-colors hover:bg-soft",
                    selected && "border-brand-blue bg-brand-blue-soft/50",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
                      selected ? "border-brand-blue bg-brand-blue text-white" : "border-border",
                    )}
                  >
                    {selected ? <Check className="size-3" /> : null}
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-ink">
                      {address.fullName}
                      {address.isDefault ? <span className="font-normal text-muted-foreground"> · Default</span> : null}
                    </span>
                    <span className="block truncate text-muted-foreground">
                      {address.line1}, {address.area}, {address.city} – {address.pincode}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <CheckoutAddressFields register={register} errors={errors} />

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-white px-4 pt-3 pb-3 md:static md:border-0 md:bg-transparent md:p-0">
        <Button type="submit" size="lg" className="w-full md:w-auto md:min-w-56">
          Continue to Review
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </form>
  );
}
