"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { CountryCombobox } from "@/components/ui/country-combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TaxIdTypeCombobox } from "@/components/ui/tax-id-type-combobox";
import { InvoiceRecipientsField } from "@/features/brands/components/invoice-recipients-field";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import {
  type BrandBillingFormValues,
  brandBillingFormSchema,
  normalizeInvoiceRecipients,
} from "@/features/brands/schema";
import { whenSucceeded } from "@/lib/when-succeeded";
import { brandUpdateBillingInfoAction } from "../actions/update-billing-info";

interface BrandBillingFormProps {
  billingEmail: string | null;
  billingAddress: {
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postalCode: string;
    country: string;
  } | null;
  taxId: string | null;
  taxIdType: string | null;
  invoiceRecipients: string[];
}

export function BrandBillingForm({
  billingEmail,
  billingAddress,
  taxId,
  taxIdType,
  invoiceRecipients,
}: BrandBillingFormProps) {
  const form = useForm<BrandBillingFormValues>({
    resolver: zodResolver(brandBillingFormSchema),
    defaultValues: {
      billingEmail: billingEmail ?? "",
      billingAddress: {
        line1: billingAddress?.line1 ?? "",
        line2: billingAddress?.line2 ?? "",
        city: billingAddress?.city ?? "",
        state: billingAddress?.state ?? "",
        postalCode: billingAddress?.postalCode ?? "",
        country: billingAddress?.country ?? "",
      },
      taxId: taxId ?? "",
      taxIdType: taxIdType ?? "",
      invoiceRecipients: invoiceRecipients.join("\n"),
    },
    mode: "onBlur",
  });

  const { executeAsync, isPending } = useAction(brandUpdateBillingInfoAction, {
    onSuccess: () => {
      const values = form.getValues();
      form.reset({
        ...values,
        invoiceRecipients: normalizeInvoiceRecipients(
          values.invoiceRecipients,
        ).join("\n"),
      });
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save billing details");
    },
  });

  const countryValue = form.watch("billingAddress.country");
  const taxRequired = isEuTaxCountry(countryValue);
  useEffect(() => {
    if (countryValue && form.getValues("taxId")) void form.trigger("taxId");
  }, [countryValue, form]);

  async function onSubmit(values: BrandBillingFormValues) {
    const input = {
      ...values,
      invoiceRecipients: normalizeInvoiceRecipients(values.invoiceRecipients),
    };
    await whenSucceeded(executeAsync(input), () =>
      toast.success("Billing details saved"),
    );
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="space-y-6"
    >
      <FieldSet>
        <FieldGroup>
          <Controller
            control={form.control}
            name="billingEmail"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor="billingEmail" required>
                  Billing email
                </FieldLabel>
                <Input
                  {...field}
                  id="billingEmail"
                  type="email"
                  placeholder="billing@company.com"
                  aria-invalid={fieldState.invalid || undefined}
                />
                <FieldDescription>
                  Stripe sends invoices and payment reminders to this address.
                </FieldDescription>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            control={form.control}
            name="invoiceRecipients"
            render={({ field, fieldState }) => (
              <InvoiceRecipientsField {...field} error={fieldState.error} />
            )}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="billingAddress.line1"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingLine1" required>
                    Address line 1
                  </FieldLabel>
                  <Input
                    {...field}
                    id="billingLine1"
                    placeholder="Street address"
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.line2"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingLine2">Address line 2</FieldLabel>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    id="billingLine2"
                    placeholder="Apt, suite, etc."
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.city"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingCity" required>
                    City
                  </FieldLabel>
                  <Input
                    {...field}
                    id="billingCity"
                    placeholder="City"
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.state"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingState">
                    State or province
                  </FieldLabel>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    id="billingState"
                    placeholder="State or province"
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.postalCode"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingPostalCode" required>
                    Postal code
                  </FieldLabel>
                  <Input
                    {...field}
                    id="billingPostalCode"
                    placeholder="Postal code"
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.country"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingCountry" required>
                    Country
                  </FieldLabel>
                  <CountryCombobox
                    id="billingCountry"
                    value={field.value}
                    onChange={field.onChange}
                    invalid={fieldState.invalid}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="taxIdType"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="taxIdType">Tax ID type</FieldLabel>
                  <TaxIdTypeCombobox
                    id="taxIdType"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    invalid={fieldState.invalid}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="taxId"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="taxId" required={taxRequired}>
                    Tax ID
                  </FieldLabel>
                  <Input
                    {...field}
                    id="taxId"
                    placeholder={
                      taxRequired
                        ? "VAT / Tax identification number"
                        : "Leave blank if not applicable"
                    }
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>
        </FieldGroup>
      </FieldSet>

      <div>
        <Button type="submit" variant="outline" disabled={isPending}>
          {isPending && <SpinnerIcon className="size-4 animate-spin" />}
          Save changes
        </Button>
      </div>
    </form>
  );
}
