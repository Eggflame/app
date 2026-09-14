"use client";

import {
  type Control,
  Controller,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { CountryCombobox } from "@/components/ui/country-combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Field paths for a billing/registered address, supplied by the parent form so
 * the component stays generic. Each parent declares the address at a different
 * path (`billingAddress.line1`, flat `line1`, `address.line1`), and passing the
 * typed `FieldPath<T>` keeps every binding type-checked with no casts.
 */
export interface AddressFieldNames<T extends FieldValues> {
  line1: FieldPath<T>;
  line2: FieldPath<T>;
  city: FieldPath<T>;
  state: FieldPath<T>;
  postalCode: FieldPath<T>;
  country: FieldPath<T>;
}

type AddressFieldKey = keyof AddressFieldNames<FieldValues>;

interface BillingAddressFieldsProps<T extends FieldValues> {
  control: Control<T>;
  names: AddressFieldNames<T>;
  required?: AddressFieldKey[];
}

export function BillingAddressFields<T extends FieldValues>({
  control,
  names,
  required = [],
}: BillingAddressFieldsProps<T>) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Controller
        control={control}
        name={names.line1}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("line1")}>
              Address line 1
            </FieldLabel>
            <Input
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="Street address"
              aria-invalid={fieldState.invalid || undefined}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      <Controller
        control={control}
        name={names.line2}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("line2")}>
              Address line 2
            </FieldLabel>
            <Input
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="Apt, suite, etc."
              aria-invalid={fieldState.invalid || undefined}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      <Controller
        control={control}
        name={names.city}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("city")}>City</FieldLabel>
            <Input
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="City"
              aria-invalid={fieldState.invalid || undefined}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      <Controller
        control={control}
        name={names.state}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("state")}>
              State / Province
            </FieldLabel>
            <Input
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="State"
              aria-invalid={fieldState.invalid || undefined}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      <Controller
        control={control}
        name={names.postalCode}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("postalCode")}>
              Postal code
            </FieldLabel>
            <Input
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="Postal code"
              aria-invalid={fieldState.invalid || undefined}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      <Controller
        control={control}
        name={names.country}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel required={required.includes("country")}>
              Country
            </FieldLabel>
            <CountryCombobox
              value={String(field.value ?? "")}
              onChange={field.onChange}
              invalid={fieldState.invalid}
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
    </div>
  );
}
