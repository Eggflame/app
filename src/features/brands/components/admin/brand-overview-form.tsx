"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Info } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { BillingAddressFields } from "@/components/shared/billing-address-fields";
import { FormShell } from "@/components/shared/form-shell";
import { CurrencyCombobox } from "@/components/ui/currency-combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldOptional,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { TaxIdTypeCombobox } from "@/components/ui/tax-id-type-combobox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { stripeDashboardUrl } from "@/config/stripe";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { adminSaveBillingInfoAction } from "@/features/brands/actions";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { cn } from "@/lib/utils";

const schema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    billingEmail: z.email("Invalid email address"),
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
    autoFinalizeInvoices: z.boolean(),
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
  });

type FormValues = z.infer<typeof schema>;

interface BrandOverviewFormProps {
  organizationId: string;
  name: string;
  stripeCustomerId: string | null;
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
  currency: string;
  currencyLocked: boolean;
  paymentTerms: number | null;
  autoFinalizeInvoices: boolean;
}

export function BrandOverviewForm({
  organizationId,
  name,
  stripeCustomerId,
  billingEmail,
  billingAddress,
  taxId,
  taxIdType,
  currency,
  currencyLocked,
  paymentTerms,
  autoFinalizeInvoices,
}: BrandOverviewFormProps) {
  const defaultValues: FormValues = {
    name,
    billingEmail: billingEmail ?? "",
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
    autoFinalizeInvoices,
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });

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

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values, dirty) => {
      if (dirty.name) {
        await updateOrg({ id: organizationId, name: values.name });
      }
      const billingDirty = Object.keys(dirty).some((k) => k !== "name");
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
          autoFinalizeInvoices: values.autoFinalizeInvoices,
        });
      }
    },
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-8 pb-32">
      <SectionShell title="Details" description="Update brand name.">
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input {...field} placeholder="Brand name" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <Separator />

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
          {stripeCustomerId ? (
            <a
              href={stripeDashboardUrl(`/customers/${stripeCustomerId}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {stripeCustomerId}
              <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
      </SectionShell>

      <Separator />

      <SectionShell
        title="Billing address"
        description="Where invoices will be addressed. Synced to Stripe."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="billingEmail"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Billing email</FieldLabel>
                  <Input {...field} type="email" placeholder="ap@brand.com" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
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
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <Separator />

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
                    <FieldLabel>
                      Tax ID
                      {!taxRequired && <FieldOptional />}
                    </FieldLabel>
                    <Input
                      {...field}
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
                    <FieldLabel>
                      Tax ID type
                      {!taxRequired && <FieldOptional />}
                    </FieldLabel>
                    <TaxIdTypeCombobox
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
                    <FieldLabel>Currency</FieldLabel>
                    <CurrencyCombobox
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
                    <FieldLabel>Payment terms (days)</FieldLabel>
                    <Input
                      type="number"
                      value={field.value}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value ? Number(e.target.value) : 30,
                        )
                      }
                      placeholder="30"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
            <Controller
              control={form.control}
              name="autoFinalizeInvoices"
              render={({ field }) => (
                <div className="flex items-center justify-between rounded-lg border bg-card p-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium">
                        Auto-finalize invoices
                      </span>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Info className="size-3.5 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-64">
                          When enabled, invoices are automatically finalized and
                          sent to the brand upon campaign activation. When
                          disabled, invoices are created as drafts for admin
                          review.
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Send invoices automatically when campaigns activate.
                    </p>
                  </div>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    aria-label="Auto-finalize invoices"
                  />
                </div>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <FormShell {...formShellProps} />
    </form>
  );
}
