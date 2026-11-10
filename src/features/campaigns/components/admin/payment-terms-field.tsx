"use client";

import type { Ref } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { paymentTermsDaysSchema } from "@/features/campaigns/schema";
import {
  dueDateFor,
  paymentTermsDaysFor,
  paymentTermsOverrideFrom,
} from "@/features/invoices/payment-terms";
import { formatDate } from "@/lib/format";

export function PaymentTermsField({
  name,
  value,
  onChange,
  onBlur,
  inputRef,
  error,
  brand,
  locale,
  timeZone,
}: {
  name: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  onBlur: () => void;
  inputRef: Ref<HTMLInputElement>;
  error: string | undefined;
  brand: { paymentTerms: number | null } | null;
  locale: string;
  timeZone: string;
}) {
  const override = value ?? null;
  const brandDays = brand ? paymentTermsDaysFor(null, brand) : null;
  const overrideIsValid =
    override === null || paymentTermsDaysSchema.safeParse(override).success;
  const estimatedDueDate =
    brand && overrideIsValid
      ? dueDateFor({ paymentTermsDays: override }, brand)
      : null;

  return (
    <Field data-invalid={Boolean(error) || undefined}>
      <FieldLabel htmlFor="paymentTermsDays">Payment terms (days)</FieldLabel>
      <Input
        id="paymentTermsDays"
        type="number"
        inputMode="numeric"
        min={0}
        max={365}
        step={1}
        name={name}
        ref={inputRef}
        value={override ?? ""}
        placeholder={brandDays === null ? undefined : String(brandDays)}
        onChange={(e) => onChange(paymentTermsOverrideFrom(e.target.value))}
        onBlur={onBlur}
        aria-invalid={Boolean(error) || undefined}
        className="max-w-32"
      />
      {brandDays !== null ? (
        <FieldDescription>Brand default: {brandDays} days</FieldDescription>
      ) : null}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : estimatedDueDate ? (
        <FieldDescription>
          Estimated due date:{" "}
          {formatDate(estimatedDueDate, { locale, timeZone })}
        </FieldDescription>
      ) : null}
    </Field>
  );
}
