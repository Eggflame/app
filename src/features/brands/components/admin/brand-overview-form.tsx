"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ExternalLinkIcon } from "@/components/icons";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { BillingAddressFields } from "@/components/shared/billing-address-fields";
import { FormShell } from "@/components/shared/form-shell";
import { NameInput } from "@/components/shared/name-input";
import { CurrencyCombobox } from "@/components/ui/currency-combobox";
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
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { InternalNotesField } from "@/features/admins/components/internal-notes-field";
import { adminSaveBillingInfoAction } from "@/features/brands/actions";
import { InvoiceRecipientsField } from "@/features/brands/components/invoice-recipients-field";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import {
  normalizeInvoiceRecipients,
  refuseBadInvoiceRecipients,
  refuseUnsupportedTaxId,
} from "@/features/brands/schema";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";
import { cn } from "@/lib/utils";

const schema = z
  .object({
    name: z
      .string()
      .min(2, "Name must be at least 2 characters")
      .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
    internalNotes: z.string(),
    billingEmail: z.email("Invalid email address"),
    invoiceRecipients: z.string(),
    line1: z.string().min(1, "Address line 1 is required"),
    line2: z.string().optional(),
    city: z.string().min(1, "City is required"),
    state: z.string().optional(),
    postalCode: z.string().min(1, "Postal code is required"),
    country: z.string().min(1, "Country is required"),
    taxId: z.string(),
    taxIdType: z.string().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO 4217 code"),
    paymentTerms: z
      .number()
      .int()
      .min(1, "Must be at least 1 day")
      .max(365, "Must be at most 365 days"),
  })
  .superRefine((val, ctx) => {
    // Tax ID is required for EU brands (VAT obligation); for non-EU brands
    // it's optional since they typically don't have an equivalent identifier.
    if (isEuTaxCountry(val.country) && !val.taxId.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["taxId"],
        message: "Tax ID is required for EU brands",
      });
    }
    refuseUnsupportedTaxId(
      { billingAddress: val, taxId: val.taxId.trim() },
      ctx,
    );
    refuseBadInvoiceRecipients(
      normalizeInvoiceRecipients(val.invoiceRecipients),
      val.billingEmail,
      ctx,
    );
  });

type FormValues = z.infer<typeof schema>;

interface BrandOverviewFormProps {
  organizationId: string;
  name: string;
  internalNotes: string | null;
  stripeCustomerId: string | null;
  stripeCustomerUrl: string | null;
  billingEmail: string | null;
  invoiceRecipients: string[];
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
  currency: string;
  currencyLocked: boolean;
  paymentTerms: number | null;
}

export function BrandOverviewForm({
  organizationId,
  name,
  internalNotes,
  stripeCustomerId,
  stripeCustomerUrl,
  billingEmail,
  invoiceRecipients,
  billingAddress,
  taxId,
  taxIdType,
  currency,
  currencyLocked,
  paymentTerms,
}: BrandOverviewFormProps) {
  const defaultValues: FormValues = {
    name,
    internalNotes: internalNotes ?? "",
    billingEmail: billingEmail ?? "",
    invoiceRecipients: invoiceRecipients.join("\n"),
    line1: billingAddress?.line1 ?? "",
    line2: billingAddress?.line2 ?? "",
    city: billingAddress?.city ?? "",
    state: billingAddress?.state ?? "",
    postalCode: billingAddress?.postalCode ?? "",
    country: billingAddress?.country ?? "",
    taxId: taxId ?? "",
    taxIdType: taxIdType ?? "",
    currency,
    paymentTerms: paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS,
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });
  const [resetKey, setResetKey] = useState(0);

  const { executeAsync: updateOrg } = useAction(adminUpdateOrganizationAction, {
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update details");
    },
  });
  const { executeAsync: saveBilling } = useAction(adminSaveBillingInfoAction, {
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save billing information");
    },
  });

  const countryValue = form.watch("country");
  const taxRequired = isEuTaxCountry(countryValue);
  useEffect(() => {
    if (countryValue && form.getValues("taxId")) void form.trigger("taxId");
  }, [countryValue, form]);

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values, dirty) => {
      if (dirty.name || dirty.internalNotes) {
        await updateOrg({
          id: organizationId,
          name: values.name,
          internalNotes: values.internalNotes,
        });
      }
      const billingDirty = Object.keys(dirty).some(
        (k) => k !== "name" && k !== "internalNotes",
      );
      if (billingDirty) {
        await saveBilling({
          organizationId,
          billingEmail: values.billingEmail,
          billingAddress: {
            line1: values.line1,
            line2: values.line2,
            city: values.city,
            state: values.state,
            postalCode: values.postalCode,
            country: values.country,
          },
          taxId: values.taxId,
          taxIdType: values.taxIdType,
          currency: values.currency,
          paymentTerms: values.paymentTerms,
          invoiceRecipients: normalizeInvoiceRecipients(
            values.invoiceRecipients,
          ),
        });
      }
    },
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-10">
      <SectionShell
        title="Details"
        description="Name and notes only admins see."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="name" required>
                    Name
                  </FieldLabel>
                  <NameInput {...field} id="name" placeholder="Brand name" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="internalNotes"
              render={({ field }) => (
                <InternalNotesField
                  value={field.value}
                  onChange={field.onChange}
                  resetKey={resetKey}
                />
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
      <SectionShell
        title="Stripe customer"
        description="A Stripe customer record exists for this brand and is used to issue invoices."
      >
        <div className="flex items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm">
            <span
              className={cn(
                "size-2 rounded-full",
                stripeCustomerId ? "bg-success" : "bg-muted-foreground/40",
              )}
            />
            <span className="font-medium">
              {stripeCustomerId ? "Connected" : "Not connected"}
            </span>
          </div>
          {stripeCustomerId && stripeCustomerUrl ? (
            <a
              href={stripeCustomerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {stripeCustomerId}
              <ExternalLinkIcon className="size-3" />
            </a>
          ) : null}
        </div>
      </SectionShell>
      <SectionShell
        title="Billing address"
        description="Where invoices are addressed and sent. Extra recipients stay in Eggflame and never reach Stripe."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="billingEmail"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="billingEmail" required>
                    Billing email
                  </FieldLabel>
                  <Input
                    {...field}
                    id="billingEmail"
                    type="email"
                    placeholder="ap@brand.com"
                  />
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
            <BillingAddressFields
              control={form.control}
              names={{
                line1: "line1",
                line2: "line2",
                city: "city",
                state: "state",
                postalCode: "postalCode",
                country: "country",
              }}
              required={["line1", "city", "postalCode", "country"]}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
      <SectionShell
        title="Tax & invoicing"
        description="Tax identification and how invoices are issued."
      >
        <FieldSet>
          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="taxId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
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
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="taxIdType"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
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
                name="currency"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="currency" required>
                      Currency
                    </FieldLabel>
                    <CurrencyCombobox
                      id="currency"
                      value={field.value}
                      onChange={field.onChange}
                      disabled={currencyLocked}
                      invalid={fieldState.invalid}
                    />
                    <FieldDescription>
                      {currencyLocked
                        ? "Locked by the first finalized invoice."
                        : "Locks once the first invoice is finalized. Enforced by Stripe."}
                    </FieldDescription>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="paymentTerms"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="paymentTerms" required>
                      Payment terms (days)
                    </FieldLabel>
                    <Input
                      id="paymentTerms"
                      type="number"
                      value={field.value}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value ? Number(e.target.value) : 30,
                        )
                      }
                      placeholder="30"
                      className="max-w-32"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <FormShell
        {...formShellProps}
        visible={formShellProps.isDirty}
        onDiscard={() => {
          formShellProps.onDiscard();
          setResetKey((key) => key + 1);
        }}
      />
    </form>
  );
}
