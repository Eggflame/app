"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CountryCombobox } from "@/components/ui/country-combobox";
import { CurrencyCombobox } from "@/components/ui/currency-combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { TaxIdTypeCombobox } from "@/components/ui/tax-id-type-combobox";
import { DEFAULT_CURRENCY, DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { adminCreateBrandAction } from "@/features/brands/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/brands/schema";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

type FormValues = CreateBrandInput;

function emptyDefaults(): FormValues {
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
  };
}

function withBillingEmailDefault(values: FormValues): FormValues {
  if (values.billingEmail) return values;
  return { ...values, billingEmail: values.ownerEmail };
}

function OptionalLabel({ children }: { children: React.ReactNode }) {
  return (
    <FieldLabel className="items-baseline gap-1.5">
      <span>{children}</span>
      <span className="text-[11px] font-normal text-muted-foreground/70">
        (optional)
      </span>
    </FieldLabel>
  );
}

export function BrandCreatePage() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);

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

  const hasSubmittedRef = React.useRef(false);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const { execute, status } = useAction(adminCreateBrandAction, {
    onSuccess: ({ data }) => {
      hasSubmittedRef.current = true;
      toast.success("Brand created");
      if (data?.orgId) {
        router.push(`/admin/brands/${data.orgId}`);
      } else {
        router.push("/admin/brands");
      }
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create brand");
    },
  });

  const isPending = status === "executing";
  const values = form.watch();
  const parsed = createBrandSchema.safeParse(withBillingEmailDefault(values));
  const isValid = parsed.success;
  const missingCount = parsed.success ? 0 : parsed.error.issues.length;
  const readinessMessage = isValid
    ? "Ready to create"
    : `Fill in ${missingCount} required field${missingCount === 1 ? "" : "s"} to create`;

  function onSubmit(values: FormValues) {
    execute(withBillingEmailDefault(values));
  }

  function handleDiscard() {
    setDiscardOpen(false);
    router.push("/admin/brands");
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
          <h1 className="font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold leading-[1.1] tracking-[-0.03em]">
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
                  <FieldLabel htmlFor="name">Brand name</FieldLabel>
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
                    <FieldLabel htmlFor="ownerName">Contact name</FieldLabel>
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
                    <FieldLabel htmlFor="ownerEmail">Contact email</FieldLabel>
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
                    <FieldLabel>Currency</FieldLabel>
                    <CurrencyCombobox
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

            <Controller
              control={form.control}
              name="billingAddress.line1"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="billingAddress.line1">
                    Address line 1
                  </FieldLabel>
                  <Input
                    id="billingAddress.line1"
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
              name="billingAddress.line2"
              render={({ field }) => (
                <Field>
                  <OptionalLabel>Address line 2</OptionalLabel>
                  <Input {...field} value={field.value ?? ""} />
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="billingAddress.city"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="billingAddress.city">City</FieldLabel>
                    <Input
                      id="billingAddress.city"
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
                name="billingAddress.postalCode"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="billingAddress.postalCode">
                      Postal code
                    </FieldLabel>
                    <Input
                      id="billingAddress.postalCode"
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

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="billingAddress.state"
                render={({ field }) => (
                  <Field>
                    <OptionalLabel>State / region</OptionalLabel>
                    <Input {...field} value={field.value ?? ""} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="billingAddress.country"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel>Country</FieldLabel>
                    <CountryCombobox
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
                render={({ field }) => (
                  <Field>
                    <OptionalLabel>Tax ID</OptionalLabel>
                    <Input {...field} value={field.value ?? ""} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="taxIdType"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <OptionalLabel>Tax ID type</OptionalLabel>
                    <TaxIdTypeCombobox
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
                  <FieldLabel htmlFor="paymentTerms">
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

        <StickyFooter>
          <StickyFooterStatus message={readinessMessage} />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (form.formState.isDirty) {
                  setDiscardOpen(true);
                } else {
                  router.push("/admin/brands");
                }
              }}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Create brand
            </Button>
          </div>
        </StickyFooter>
      </form>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this brand?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
