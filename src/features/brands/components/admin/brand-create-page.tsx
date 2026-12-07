"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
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
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TaxIdTypeCombobox } from "@/components/ui/tax-id-type-combobox";
import { DEFAULT_CURRENCY, DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { adminCreateBrandAction } from "@/features/brands/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/brands/schema";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { awaitRedirect } from "@/lib/await-redirect";

type FormValues = CreateBrandInput;

export function emptyDefaults(): FormValues {
  return {
    name: "",
    ownerEmail: "",
    ownerName: "",
    billingEmail: "",
    currency: DEFAULT_CURRENCY,
    paymentTerms: DEFAULT_PAYMENT_TERMS_DAYS,
    taxId: "",
    taxIdType: "",
    billingAddress: {
      line1: "",
      line2: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
    },
    internalNotes: "",
  };
}

function withBillingEmailDefault(values: FormValues): FormValues {
  if (values.billingEmail) return values;
  return { ...values, billingEmail: values.ownerEmail };
}

export function countMissingFields(values: FormValues) {
  const parsed = createBrandSchema.safeParse(withBillingEmailDefault(values));
  if (parsed.success) return 0;
  const paths = parsed.error.issues.map((issue) => issue.path.join("."));
  return new Set(
    values.billingEmail ? paths : paths.filter((p) => p !== "billingEmail"),
  ).size;
}

export function BrandCreatePage() {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: (values, ctx, options) =>
      zodResolver(createBrandSchema)(
        withBillingEmailDefault(values as FormValues),
        ctx,
        options,
      ),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });
  const countryValue = form.watch("billingAddress.country");
  useEffect(() => {
    if (countryValue && form.getValues("taxId")) form.trigger("taxId");
  }, [countryValue, form]);

  const hasSubmittedRef = React.useRef(false);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const { executeAsync, status } = useAction(adminCreateBrandAction);

  const isPending = status === "executing";
  const values = form.watch();
  const missingCount = countMissingFields(values);
  const isValid = missingCount === 0;
  const readinessMessage = isValid
    ? "Ready to create"
    : `Fill in ${missingCount} required field${missingCount === 1 ? "" : "s"} to create`;

  async function onSubmit(values: FormValues) {
    const outcome = await awaitRedirect(
      executeAsync(withBillingEmailDefault(values)),
    );
    if (outcome.redirected) {
      hasSubmittedRef.current = true;
      toast.success("Brand created");
      return;
    }
    toast.error(outcome.result.serverError ?? "Failed to create brand");
  }

  return (
    <div className="pb-32">
      <Link
        href="/admin/brands"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Brands
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-10">
        <header className="space-y-1">
          <h1 className="font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold leading-[1.1]">
            New brand
          </h1>
          <p className="text-xs text-muted-foreground">Draft until created</p>
        </header>

        <SectionShell
          title="Identity"
          description="Brand name and primary contact."
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="name" required>
                    Brand name
                  </FieldLabel>
                  <Input
                    id="name"
                    {...field}
                    placeholder="e.g. Acme Co."
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  {fieldState.error?.message ? (
                    <FieldError>{fieldState.error.message}</FieldError>
                  ) : null}
                </Field>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="ownerName"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="ownerName" required>
                      Contact name
                    </FieldLabel>
                    <Input
                      id="ownerName"
                      {...field}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="ownerEmail"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="ownerEmail" required>
                      Contact email
                    </FieldLabel>
                    <Input
                      id="ownerEmail"
                      type="email"
                      {...field}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Billing"
          description="Invoiced from day one. Currency cannot change once first invoice is finalized."
        >
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="billingEmail"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="billingEmail">
                      Billing email
                    </FieldLabel>
                    <Input
                      id="billingEmail"
                      type="email"
                      {...field}
                      placeholder={values.ownerEmail || undefined}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : (
                      <FieldDescription>
                        Defaults to contact email if left blank.
                      </FieldDescription>
                    )}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="currency"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="currency" required>
                      Currency
                    </FieldLabel>
                    <CurrencyCombobox
                      id="currency"
                      value={field.value}
                      onChange={field.onChange}
                      invalid={fieldState.invalid}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              />
            </div>

            <BillingAddressFields
              control={form.control}
              names={{
                line1: "billingAddress.line1",
                line2: "billingAddress.line2",
                city: "billingAddress.city",
                state: "billingAddress.state",
                postalCode: "billingAddress.postalCode",
                country: "billingAddress.country",
              }}
              required={["line1", "city", "postalCode", "country"]}
            />
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Tax & invoicing"
          description="Tax identification and payment terms for this brand."
        >
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="taxId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="taxId">Tax ID</FieldLabel>
                    <Input
                      {...field}
                      id="taxId"
                      value={field.value ?? ""}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.error && (
                      <FieldError>{fieldState.error.message}</FieldError>
                    )}
                  </Field>
                )}
              />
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
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : (
                      <FieldDescription>
                        Defaults to the country&apos;s primary type if blank.
                      </FieldDescription>
                    )}
                  </Field>
                )}
              />
            </div>
            <Controller
              control={form.control}
              name="paymentTerms"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="paymentTerms" required>
                    Payment terms (days)
                  </FieldLabel>
                  <Input
                    id="paymentTerms"
                    type="number"
                    value={field.value ?? ""}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                      )
                    }
                    onBlur={field.onBlur}
                    name={field.name}
                    ref={field.ref}
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  {fieldState.error?.message ? (
                    <FieldError>{fieldState.error.message}</FieldError>
                  ) : null}
                </Field>
              )}
            />
          </FieldGroup>
        </SectionShell>

        <SectionShell title="Internal notes">
          <Controller
            control={form.control}
            name="internalNotes"
            render={({ field }) => (
              <Field>
                <RichTextEditor
                  label="Internal notes"
                  defaultMarkdown={field.value ?? ""}
                  onMarkdownChange={field.onChange}
                  placeholder="Notes for the team. Never shown to brands or creators."
                />
              </Field>
            )}
          />
        </SectionShell>

        <FormShell
          statusMessage={readinessMessage}
          isDirty={form.formState.isDirty}
          discardTitle="Discard this brand?"
          discardDescription="Your changes haven't been saved. This can't be undone."
          onDiscard={() => router.push("/admin/brands")}
          submitLabel="Create brand"
          submitDisabled={!isValid || isPending}
          submitPending={isPending}
        />
      </form>
    </div>
  );
}
