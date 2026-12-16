"use client";

import type { ComponentProps } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

interface InvoiceRecipientsFieldProps
  extends Omit<ComponentProps<typeof Textarea>, "id"> {
  error?: { message?: string };
}

export function InvoiceRecipientsField({
  error,
  ...textarea
}: InvoiceRecipientsFieldProps) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor="invoiceRecipients">
        Extra invoice recipients
      </FieldLabel>
      <Textarea
        {...textarea}
        id="invoiceRecipients"
        rows={3}
        placeholder={"finance@company.com\ncontact@company.com"}
        aria-invalid={error ? true : undefined}
      />
      <FieldDescription>
        One address per line. Each gets an email with a link to every new
        invoice.
      </FieldDescription>
      <FieldError errors={[error]} />
    </Field>
  );
}
