"use client";

import { useId } from "react";
import {
  type Control,
  Controller,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { CountryCombobox } from "@/components/ui/country-combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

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
  const idPrefix = useId();

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Controller
        control={control}
        name={names.line1}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel
              htmlFor={`${idPrefix}-line1`}
              required={required.includes("line1")}
            >
              Address line 1
            </FieldLabel>
            <Input
              id={`${idPrefix}-line1`}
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
            <FieldLabel
              htmlFor={`${idPrefix}-line2`}
              required={required.includes("line2")}
            >
              Address line 2
            </FieldLabel>
            <Input
              id={`${idPrefix}-line2`}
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
            <FieldLabel
              htmlFor={`${idPrefix}-city`}
              required={required.includes("city")}
            >
              City
            </FieldLabel>
            <Input
              id={`${idPrefix}-city`}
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
            <FieldLabel
              htmlFor={`${idPrefix}-state`}
              required={required.includes("state")}
            >
              State or province
            </FieldLabel>
            <Input
              id={`${idPrefix}-state`}
              name={field.name}
              ref={field.ref}
              value={String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="State or province"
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
            <FieldLabel
              htmlFor={`${idPrefix}-postalCode`}
              required={required.includes("postalCode")}
            >
              Postal code
            </FieldLabel>
            <Input
              id={`${idPrefix}-postalCode`}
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
            <FieldLabel
              htmlFor={`${idPrefix}-country`}
              required={required.includes("country")}
            >
              Country
            </FieldLabel>
            <CountryCombobox
              id={`${idPrefix}-country`}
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
