"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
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
import { FloatingField } from "@/components/ui/floating-field";
import { FloatingInput } from "@/components/ui/floating-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { adminCreateBrandAction } from "@/features/brands/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/brands/schema";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { useLocalStorageDraft } from "@/hooks/use-localstorage-draft";
import { CURRENCIES } from "@/lib/currencies";

const DRAFT_KEY = "eggflame:draft:brand-new";

type FormValues = CreateBrandInput;

function emptyDefaults(): FormValues {
  return {
    name: "",
    ownerEmail: "",
    ownerName: "",
    billingEmail: "",
    currency: "USD",
    paymentTerms: 30,
    taxId: "",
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

function formatTimeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function BrandCreatePage() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(createBrandSchema),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });

  const draft = useLocalStorageDraft<FormValues>({ key: DRAFT_KEY });
  const hasRestoredRef = React.useRef(false);
  const hasSubmittedRef = React.useRef(false);

  // Hydrate from localStorage on mount.
  React.useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    const restored = draft.restore();
    if (restored) {
      form.reset(restored.value, { keepDirty: true });
      toast.success("Restored your unsaved brand", {
        description: `From ${formatTimeAgo(restored.savedAt)} — saved locally on this device.`,
        action: {
          label: "Discard",
          onClick: () => {
            draft.clear();
            form.reset(emptyDefaults());
          },
        },
      });
    }
  }, [draft, form]);

  // Persist on every dirty change.
  const watched = useWatch({ control: form.control });
  React.useEffect(() => {
    if (!form.formState.isDirty) return;
    draft.save(form.getValues());
  }, [watched, draft, form]);

  // Default billing email to owner email when admin tabs out of owner email
  // and billing email is still empty. Keeps the "Defaults to owner — edit to
  // override" promise without surprising the admin if they typed one already.
  const ownerEmail = form.watch("ownerEmail");
  React.useEffect(() => {
    if (!ownerEmail) return;
    const billing = form.getValues("billingEmail");
    if (!billing) {
      form.setValue("billingEmail", ownerEmail, { shouldDirty: false });
    }
  }, [ownerEmail, form]);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const { execute, status } = useAction(adminCreateBrandAction, {
    onSuccess: ({ data }) => {
      hasSubmittedRef.current = true;
      draft.clear();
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
  const isValid = form.formState.isValid;
  const errors = form.formState.errors;
  const requiredCount = countMissingRequired(errors, form.getValues());
  const readinessMessage = isValid
    ? "Ready to create — saved as draft on this device"
    : `Fill in ${requiredCount} required field${requiredCount === 1 ? "" : "s"} to create`;

  function onSubmit(values: FormValues) {
    execute(values);
  }

  function handleDiscard() {
    draft.clear();
    setDiscardOpen(false);
    router.push("/admin/brands");
  }

  const nameValue = form.watch("name");

  return (
    <div className="container mx-auto max-w-5xl pb-32">
      <Link
        href="/admin/brands"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Brands
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-8">
        {/* Header */}
        <div className="space-y-1">
          <Controller
            control={form.control}
            name="name"
            render={({ field }) => (
              <input
                {...field}
                placeholder="Untitled brand"
                aria-label="Brand name"
                className="w-full bg-transparent border-0 outline-none placeholder:text-muted-foreground/40 font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold tracking-[-0.03em] leading-[1.1]"
              />
            )}
          />
          <p className="text-xs text-muted-foreground">
            created{" "}
            {new Date().toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>

        {/* OWNER section */}
        <section className="space-y-4 border-t pt-6">
          <div className="flex items-baseline gap-2">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
              OWNER
            </p>
            <p className="text-xs text-muted-foreground">
              Receives the dashboard invite
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="ownerName"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  label="Owner name"
                  errorText={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="ownerEmail"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  type="email"
                  label="Owner email"
                  errorText={fieldState.error?.message}
                />
              )}
            />
          </div>
        </section>

        {/* BILLING section */}
        <section className="space-y-4 border-t pt-6">
          <div className="flex items-baseline gap-2">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
              BILLING
            </p>
            <p className="text-xs text-muted-foreground">
              Required — invoiced from day one
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="billingEmail"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  type="email"
                  label="Billing email"
                  hint="Defaults to owner — edit to override"
                  errorText={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="currency"
              render={({ field, fieldState }) => (
                <FloatingField
                  label="Currency"
                  invalid={fieldState.invalid}
                  errorText={fieldState.error?.message}
                  hint="Snapshotted on every campaign — cannot change later"
                >
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="!h-auto w-full items-end pt-6 pb-1.5 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          <span className="font-mono">{c.symbol}</span>
                          <span className="ml-2">{c.code}</span>
                          <span className="ml-2 text-muted-foreground text-xs">
                            {c.name}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FloatingField>
              )}
            />
          </div>

          <Controller
            control={form.control}
            name="billingAddress.line1"
            render={({ field, fieldState }) => (
              <FloatingInput
                {...field}
                label="Address line 1"
                errorText={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={form.control}
            name="billingAddress.line2"
            render={({ field }) => (
              <FloatingInput
                {...field}
                value={field.value ?? ""}
                label="Address line 2"
                optional
              />
            )}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="billingAddress.city"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  label="City"
                  errorText={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="billingAddress.postalCode"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  label="Postal code"
                  errorText={fieldState.error?.message}
                />
              )}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="billingAddress.state"
              render={({ field }) => (
                <FloatingInput
                  {...field}
                  value={field.value ?? ""}
                  label="State / region"
                  optional
                />
              )}
            />
            <Controller
              control={form.control}
              name="billingAddress.country"
              render={({ field, fieldState }) => (
                <FloatingField
                  label="Country"
                  invalid={fieldState.invalid}
                  errorText={fieldState.error?.message}
                >
                  <CountryCombobox
                    value={field.value}
                    onChange={field.onChange}
                    placeholder=""
                    invalid={fieldState.invalid}
                    className="h-auto pt-6 pb-1.5"
                  />
                </FloatingField>
              )}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="taxId"
              render={({ field }) => (
                <FloatingInput
                  {...field}
                  value={field.value ?? ""}
                  label="Tax ID"
                  optional
                  hint="VAT, EIN, or local tax registration number"
                />
              )}
            />
            <Controller
              control={form.control}
              name="paymentTerms"
              render={({ field, fieldState }) => (
                <FloatingInput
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
                  label="Payment terms (days)"
                  hint="When invoices are due after issue"
                  errorText={fieldState.error?.message}
                />
              )}
            />
          </div>
        </section>

        <StickyFooter>
          <StickyFooterStatus
            saved={form.formState.isDirty}
            message={readinessMessage}
          />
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
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Create brand
            </Button>
          </div>
        </StickyFooter>
      </form>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Discard {nameValue ? nameValue : "this brand"}?
            </AlertDialogTitle>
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

function countMissingRequired(_errors: unknown, values: FormValues): number {
  // Count fields that are still empty among the required set. We use values
  // (rather than the live errors object) because RHF only populates `errors`
  // for fields that have been touched/blurred when in `onBlur` mode.
  let n = 0;
  if (!values.name || values.name.length < 2) n += 1;
  if (!values.ownerName || values.ownerName.length < 2) n += 1;
  if (!values.ownerEmail) n += 1;
  if (!values.billingEmail) n += 1;
  if (!values.currency) n += 1;
  if (!values.billingAddress?.line1) n += 1;
  if (!values.billingAddress?.city) n += 1;
  if (!values.billingAddress?.postalCode) n += 1;
  if (!values.billingAddress?.country) n += 1;
  if (!values.paymentTerms) n += 1;
  return n;
}
