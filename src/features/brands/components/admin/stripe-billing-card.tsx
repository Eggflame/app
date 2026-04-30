"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Info, Loader2, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminSaveBillingInfoAction } from "@/features/brands/actions";
import { cn } from "@/lib/utils";

const schema = z.object({
  billingEmail: z.email("Invalid email address"),
  line1: z.string().min(1, "Address line 1 is required"),
  line2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().optional(),
  postalCode: z.string().min(1, "Postal code is required"),
  country: z.string().min(1, "Country is required"),
  taxId: z.string().min(1, "Tax ID is required"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO 4217 code"),
  paymentTerms: z
    .number()
    .int()
    .min(1, "Must be at least 1 day")
    .max(365, "Must be at most 365 days"),
  autoFinalizeInvoices: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

interface StripeBillingCardProps {
  organizationId: string;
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
  currency: string;
  currencyLocked: boolean;
  paymentTerms: number | null;
  autoFinalizeInvoices: boolean;
}

export function StripeBillingCard({
  organizationId,
  stripeCustomerId,
  billingEmail,
  billingAddress,
  taxId,
  currency,
  currencyLocked,
  paymentTerms,
  autoFinalizeInvoices,
}: StripeBillingCardProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      billingEmail: billingEmail ?? "",
      line1: billingAddress?.line1 ?? "",
      line2: billingAddress?.line2 ?? "",
      city: billingAddress?.city ?? "",
      state: billingAddress?.state ?? "",
      postalCode: billingAddress?.postalCode ?? "",
      country: billingAddress?.country ?? "",
      taxId: taxId ?? "",
      currency,
      paymentTerms: paymentTerms ?? 30,
      autoFinalizeInvoices,
    },
  });

  const { executeAsync: saveBilling, status } = useAction(
    adminSaveBillingInfoAction,
    {
      onSuccess: () => {
        form.reset(form.getValues());
        toast.success("Billing information saved");
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to save billing information");
      },
    },
  );

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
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
      currency: values.currency,
      paymentTerms: values.paymentTerms,
      autoFinalizeInvoices: values.autoFinalizeInvoices,
    });
  }

  return (
    <div className="space-y-8">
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
              href={`https://dashboard.stripe.com/customers/${stripeCustomerId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {stripeCustomerId}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      </SectionShell>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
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
                    <Input
                      {...field}
                      type="email"
                      placeholder="ap@brand.com"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Controller
                  control={form.control}
                  name="line1"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Address line 1</FieldLabel>
                      <Input {...field} placeholder="Street address" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="line2"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Address line 2</FieldLabel>
                      <Input {...field} placeholder="Apt, suite, etc." />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="city"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>City</FieldLabel>
                      <Input {...field} placeholder="City" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="state"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>State / Province</FieldLabel>
                      <Input {...field} placeholder="State" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="postalCode"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Postal code</FieldLabel>
                      <Input {...field} placeholder="Postal code" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="country"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Country</FieldLabel>
                      <Input {...field} placeholder="Country code (e.g. US)" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </div>
            </FieldGroup>
          </FieldSet>
        </SectionShell>

        <SectionShell
          title="Tax & invoicing"
          description="Tax identification and how invoices are issued."
          action={
            <Button
              type="submit"
              disabled={!isValid || isSubmitting || !isDirty}
              className="px-4"
            >
              {isSubmitting && <Loader2 className="size-4 animate-spin" />}
              Save changes
            </Button>
          }
        >
          <FieldSet>
            <FieldGroup>
              <div
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
                  currencyLocked
                    ? "border-muted-foreground/20 bg-muted/40 text-muted-foreground"
                    : "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400",
                )}
              >
                {currencyLocked ? (
                  <Lock className="mt-0.5 size-3.5 shrink-0" />
                ) : (
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                )}
                <span>
                  {currencyLocked
                    ? "Locked by the first finalized invoice."
                    : "Currency locks once the first invoice is finalized. Stripe enforces this on the Customer."}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Controller
                  control={form.control}
                  name="taxId"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Tax ID</FieldLabel>
                      <Input
                        {...field}
                        placeholder="Tax identification number"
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
                      <Input
                        {...field}
                        readOnly={currencyLocked}
                        disabled={currencyLocked}
                        onChange={(e) =>
                          field.onChange(e.target.value.toUpperCase())
                        }
                        placeholder="EUR"
                        maxLength={3}
                      />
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
                            <Info className="h-3.5 w-3.5 text-muted-foreground" />
                          </TooltipTrigger>
                          <TooltipContent side="right" className="max-w-64">
                            When enabled, invoices are automatically finalized
                            and sent to the brand upon campaign activation. When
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
                    />
                  </div>
                )}
              />
            </FieldGroup>
          </FieldSet>
        </SectionShell>
      </form>
    </div>
  );
}
