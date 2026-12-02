"use client";

import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, NativeSelect } from "@/components/common/form-field";
import { INDIAN_STATES } from "@/lib/validation/indian-states";
import { normalizeMobile, type CheckoutAddressValues } from "@/lib/validation/schemas";

const digitsOnly = (value: string) => value.replace(/\D/g, "");

/** Tamil Nadu leads the list; the rest keep their usual order. */
const DEFAULT_STATE = "Tamil Nadu";
const STATES = [DEFAULT_STATE, ...INDIAN_STATES.filter((state) => state !== DEFAULT_STATE)];

interface CheckoutAddressFieldsProps {
  register: UseFormRegister<CheckoutAddressValues>;
  errors: FieldErrors<CheckoutAddressValues>;
}

/**
 * The checkout address. Required: mobile, PIN code, city and state. Name, house/street, area and delivery
 * instructions may be left empty (not labelled "optional", to keep the form light).
 */
export function CheckoutAddressFields({ register, errors }: CheckoutAddressFieldsProps) {
  return (
    <>
      <FormField id="delivery-fullName" label="Name" error={errors.fullName?.message}>
        {(control) => <Input {...control} autoComplete="name" placeholder="e.g. Asha Rao" {...register("fullName")} />}
      </FormField>

      <FormField id="delivery-mobile" label="Mobile number" error={errors.mobile?.message}>
        {(control) => (
          <div className="flex">
            <span className="flex items-center rounded-l-xl border border-r-0 border-input bg-soft px-3 text-base font-medium text-muted-foreground">
              +91
            </span>
            <Input
              {...control}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={16}
              placeholder="10-digit mobile number"
              className="rounded-l-none"
              {...register("mobile", { setValueAs: normalizeMobile })}
            />
          </div>
        )}
      </FormField>

      <div className="grid grid-cols-2 gap-3">
        <FormField id="delivery-pincode" label="PIN code" error={errors.pincode?.message}>
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              placeholder="6 digits"
              {...register("pincode", { setValueAs: digitsOnly })}
            />
          )}
        </FormField>
        <FormField id="delivery-city" label="City" error={errors.city?.message}>
          {(control) => <Input {...control} autoComplete="address-level2" {...register("city")} />}
        </FormField>
      </div>

      <FormField id="delivery-line1" label="House / flat no." error={errors.line1?.message}>
        {(control) => <Input {...control} autoComplete="address-line1" {...register("line1")} />}
      </FormField>

      <FormField id="delivery-area" label="Area / locality" error={errors.area?.message}>
        {(control) => <Input {...control} autoComplete="address-line2" {...register("area")} />}
      </FormField>

      <FormField id="delivery-state" label="State" error={errors.state?.message}>
        {(control) => (
          <NativeSelect {...control} autoComplete="address-level1" {...register("state")}>
            {STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>

      <FormField id="delivery-instructions" label="Delivery instructions" error={errors.instructions?.message}>
        {(control) => (
          <Textarea
            {...control}
            placeholder="Landmark, preferred time, gate code..."
            maxLength={200}
            {...register("instructions")}
          />
        )}
      </FormField>
    </>
  );
}
