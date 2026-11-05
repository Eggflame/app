"use client";

import { addDays } from "date-fns";
import type { Ref } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { paymentTermsDaysSchema } from "@/features/campaigns/schema";
import { formatDate } from "@/lib/format";

export function PaymentTermsField({
  name,
  value,
  onChange,
  onBlur,
  inputRef,
  error,
}: {
  name: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  onBlur: () => void;
  inputRef: Ref<HTMLInputElement>;
  error: string | undefined;
}) {
  const parsed = paymentTermsDaysSchema.safeParse(value);
  const estimatedDueDate = parsed.success
    ? addDays(new Date(), parsed.data)
    : null;

  return (
    <Field data-invalid={Boolean(error) || undefined}>
      <FieldLabel htmlFor="paymentTermsDays" required>
        Payment terms (days)
      </FieldLabel>
      <Input
        id="paymentTermsDays"
        type="number"
        inputMode="numeric"
        min={0}
        max={365}
        step={1}
        name={name}
        ref={inputRef}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? null : Number(e.target.value))
        }
        onBlur={onBlur}
        aria-invalid={Boolean(error) || undefined}
        className="max-w-32"
      />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : estimatedDueDate ? (
        <FieldDescription suppressHydrationWarning>
          Estimated due date: {formatDate(estimatedDueDate)}
        </FieldDescription>
      ) : null}
    </Field>
  );
}
