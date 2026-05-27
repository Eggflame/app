"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowUpRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import {
  type Control,
  Controller,
  type FieldValues,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { getCurrencySymbol } from "@/config/currencies";
import {
  adminCreateCampaignAction,
  getCampaignFxRatesAction,
} from "@/features/campaigns/actions";
import {
  CampaignLineItemsTableEditable,
  type CampaignTableCreator,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { createCampaignSchema } from "@/features/campaigns/schema";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { cn } from "@/lib/utils";

type Address = {
  line1: string;
  line2?: string | null;
  city: string;
  state?: string | null;
  postalCode: string;
  country: string;
} | null;

export interface CampaignCreateBrand {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  currency: string;
  stripeCustomerId: string | null;
  taxId: string | null;
  billingAddress: Address;
}

export interface CampaignCreateCreator {
  id: string;
  name: string;
  currency: string;
  primaryChannel: {
    platform: ChannelPlatform;
    handle: string;
    followerCount: number | null;
  } | null;
}

const formSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
  brief: z.string(),
  referenceId: z.string(),
  status: z.enum(["draft", "active"]),
  platformFeeAmount: z.number().min(0),
  lineItems: z.array(
    z.object({
      description: z.string(),
      amount: z.number(),
      creatorId: z.string(),
    }),
  ),
});

type FormValues = z.infer<typeof formSchema>;

function emptyDefaults(): FormValues {
  return {
    name: "",
    brief: "",
    referenceId: "",
    brandId: "",
    status: "draft",
    platformFeeAmount: 0,
    lineItems: [],
  };
}

function formatMoney(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${getCurrencySymbol(currencyCode)} ${amount.toFixed(2)}`;
  }
}

interface CampaignCreatePageProps {
  brands: CampaignCreateBrand[];
  creators: CampaignCreateCreator[];
}

export function CampaignCreatePage({
  brands,
  creators,
}: CampaignCreatePageProps) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [pendingBrandSwap, setPendingBrandSwap] = React.useState<{
    brandId: string;
    fromCurrency: string;
    toCurrency: string;
  } | null>(null);

  // Pre-select brand when arriving from a brand detail's "New Campaign" button
  // (`/admin/campaigns/new?brandId=...`). nuqs reads the URL only after
  // hydration, so we apply it via setValue once the value lands; then strip the
  // param so a refresh after the user changes brand doesn't snap back.
  const [initialBrandId, setInitialBrandId] = useQueryState(
    "brandId",
    parseAsString,
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });

  const appliedPresetRef = React.useRef(false);
  React.useEffect(() => {
    if (appliedPresetRef.current) return;
    if (!initialBrandId) return;
    if (!brands.some((b) => b.id === initialBrandId)) return;
    appliedPresetRef.current = true;
    form.setValue("brandId", initialBrandId, { shouldDirty: false });
    void setInitialBrandId(null);
  }, [initialBrandId, brands, form, setInitialBrandId]);

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "lineItems",
  });

  const hasSubmittedRef = React.useRef(false);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const brandId = useWatch({ control: form.control, name: "brandId" });
  const status = useWatch({ control: form.control, name: "status" });
  const lineItemsValue =
    useWatch({ control: form.control, name: "lineItems" }) ?? [];
  const platformFeeValue =
    useWatch({ control: form.control, name: "platformFeeAmount" }) ?? 0;
  const nameValue = useWatch({ control: form.control, name: "name" }) ?? "";

  const selectedBrand = React.useMemo(
    () => brands.find((b) => b.id === brandId) ?? null,
    [brands, brandId],
  );
  const currency = selectedBrand?.currency ?? "USD";

  // FX rates for the currently selected brand currency. Refetches when the
  // brand (and therefore currency) changes. Rate map is null until rates have
  // arrived, which is fine — the table renders "—" in that case.
  const [fxRates, setFxRates] = React.useState<Record<string, number> | null>(
    null,
  );
  const { execute: executeFxFetch } = useAction(getCampaignFxRatesAction, {
    onSuccess: ({ data, input }) => {
      // Stale-response guard: if the brand changed after the request fired,
      // ignore the result.
      if (input.base.toUpperCase() !== currency.toUpperCase()) return;
      setFxRates(data?.rates ?? null);
    },
  });
  React.useEffect(() => {
    if (!selectedBrand) {
      setFxRates(null);
      return;
    }
    setFxRates(null);
    executeFxFetch({ base: currency });
  }, [selectedBrand, currency, executeFxFetch]);

  const subtotal = React.useMemo(
    () => lineItemsValue.reduce((sum, li) => sum + (Number(li.amount) || 0), 0),
    [lineItemsValue],
  );
  const total = subtotal + (Number(platformFeeValue) || 0);

  const { execute, status: actionStatus } = useAction(
    adminCreateCampaignAction,
    {
      onSuccess: ({ data }) => {
        hasSubmittedRef.current = true;
        toast.success(
          status === "active"
            ? "Campaign created and activated"
            : "Campaign saved as draft",
        );
        const id = data?.campaign?.id;
        if (id) {
          router.push(`/admin/campaigns/${id}`);
        } else {
          router.push("/admin/campaigns");
        }
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create campaign");
      },
    },
  );

  const isPending = actionStatus === "executing";

  // Validation gates: draft = name + brand; activate adds ≥1 valid line item.
  const draftReady = nameValue.length >= 1 && Boolean(brandId);
  const allLineItemsValid =
    lineItemsValue.length > 0 &&
    lineItemsValue.every(
      (li) => li.description.trim() !== "" && li.amount > 0 && li.creatorId,
    );
  const activateReady = draftReady && allLineItemsValid;
  const ready = status === "active" ? activateReady : draftReady;

  const readinessMessage = React.useMemo(() => {
    if (status !== "active") {
      return draftReady
        ? "Saved as a draft. No invoice issued, no creator payouts."
        : "Add a name and pick a brand to save as draft.";
    }
    if (!brandId) return "Pick a brand to activate.";
    if (lineItemsValue.length === 0)
      return "Add at least one line item to activate.";
    if (!allLineItemsValid) {
      const broken = lineItemsValue.filter(
        (li) => !li.description.trim() || li.amount <= 0 || !li.creatorId,
      ).length;
      return `Resolve ${broken} line item issue${broken === 1 ? "" : "s"} to activate.`;
    }
    return `Will issue a Stripe invoice to ${selectedBrand?.name ?? "—"} for ${formatMoney(
      total,
      currency,
    )}.`;
  }, [
    status,
    draftReady,
    brandId,
    lineItemsValue,
    allLineItemsValid,
    selectedBrand,
    total,
    currency,
  ]);

  function onSubmit(values: FormValues) {
    execute({
      brandId: values.brandId,
      name: values.name,
      brief: values.brief || undefined,
      referenceId: values.referenceId || undefined,
      status: values.status,
      platformFeeAmount: values.platformFeeAmount,
      lineItems: values.lineItems.length
        ? values.lineItems.map((li) => ({
            description: li.description,
            amount: li.amount,
            creatorId: li.creatorId,
          }))
        : undefined,
    });
  }

  function handleDiscard() {
    setDiscardOpen(false);
    router.push("/admin/campaigns");
  }

  function handleBrandChange(nextBrandId: string) {
    const next = brands.find((b) => b.id === nextBrandId);
    if (!next) return;
    if (
      selectedBrand &&
      next.currency !== selectedBrand.currency &&
      lineItemsValue.length > 0
    ) {
      setPendingBrandSwap({
        brandId: nextBrandId,
        fromCurrency: selectedBrand.currency,
        toCurrency: next.currency,
      });
      return;
    }
    form.setValue("brandId", nextBrandId, { shouldDirty: true });
  }

  function confirmBrandSwap() {
    if (!pendingBrandSwap) return;
    form.setValue("brandId", pendingBrandSwap.brandId, { shouldDirty: true });
    replace([]);
    setPendingBrandSwap(null);
    toast.success(
      `Line items cleared because the new brand uses ${pendingBrandSwap.toCurrency}.`,
    );
  }

  return (
    <div className="pb-32">
      <Link
        href="/admin/campaigns"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Campaigns
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-10">
        <header className="space-y-1">
          <h1 className="font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold leading-[1.1] tracking-[-0.03em]">
            New campaign
          </h1>
          <p className="text-xs text-muted-foreground">Draft until created</p>
        </header>

        <SectionShell
          title="Details"
          description="Name, brief, and an optional reference for your records."
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="name">Campaign name</FieldLabel>
                  <Input
                    id="name"
                    {...field}
                    placeholder="e.g. Spring launch"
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
              name="brief"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="brief">
                    Brief
                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground/70">
                      (optional)
                    </span>
                  </FieldLabel>
                  <Textarea
                    id="brief"
                    {...field}
                    placeholder="What is this campaign about?"
                    className="min-h-[80px]"
                  />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="referenceId"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="referenceId">
                    Reference
                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground/70">
                      (optional)
                    </span>
                  </FieldLabel>
                  <Input
                    id="referenceId"
                    {...field}
                    placeholder="e.g. PO-123"
                    className="font-mono"
                  />
                  <FieldDescription>Appears on the invoice.</FieldDescription>
                </Field>
              )}
            />
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Brand"
          description="Pick the customer for this campaign."
        >
          {brands.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center">
              <p className="text-sm font-medium">No brands yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create one to start a campaign{" "}
                <Link
                  href="/admin/brands/new"
                  className="text-foreground underline underline-offset-2"
                >
                  →
                </Link>
              </p>
            </div>
          ) : !selectedBrand ? (
            <Controller
              control={form.control}
              name="brandId"
              render={({ field }) => (
                <Combobox
                  items={brands}
                  itemToStringValue={(b: CampaignCreateBrand) => b.id}
                  itemToStringLabel={(b: CampaignCreateBrand) =>
                    `${b.name} · ${b.currency}`
                  }
                  value={brands.find((b) => b.id === field.value) ?? null}
                  onValueChange={(v) =>
                    handleBrandChange(v ? (v as CampaignCreateBrand).id : "")
                  }
                >
                  <ComboboxInput placeholder="Select a brand…" />
                  <ComboboxContent>
                    <ComboboxList>
                      {(b: CampaignCreateBrand) => (
                        <ComboboxItem key={b.id} value={b}>
                          <span className="font-medium">{b.name}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {b.currency}
                          </span>
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                    <ComboboxEmpty>No brands match.</ComboboxEmpty>
                  </ComboboxContent>
                </Combobox>
              )}
            />
          ) : (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    BRAND
                  </p>
                  <p className="text-sm font-medium">{selectedBrand.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {selectedBrand.slug}
                  </p>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        form.setValue("brandId", "", { shouldDirty: true });
                        replace([]);
                      }}
                      className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    >
                      Change brand
                    </button>
                    <Link
                      href={`/admin/brands/${selectedBrand.organizationId}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      View brand
                      <ArrowUpRight className="size-3" />
                    </Link>
                  </div>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    BILLING ADDRESS
                  </p>
                  {selectedBrand.billingAddress ? (
                    <div className="space-y-0.5 text-sm">
                      <p>{selectedBrand.billingAddress.line1}</p>
                      {selectedBrand.billingAddress.line2 ? (
                        <p>{selectedBrand.billingAddress.line2}</p>
                      ) : null}
                      <p>
                        {selectedBrand.billingAddress.city},{" "}
                        {selectedBrand.billingAddress.state
                          ? `${selectedBrand.billingAddress.state} `
                          : ""}
                        {selectedBrand.billingAddress.postalCode}
                      </p>
                      <p>{selectedBrand.billingAddress.country}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-destructive">
                      No billing address
                    </p>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    TAX · STRIPE CUSTOMER
                  </p>
                  {selectedBrand.taxId ? (
                    <p className="text-sm">{selectedBrand.taxId}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">No tax ID</p>
                  )}
                  {selectedBrand.stripeCustomerId ? (
                    <p className="font-mono text-xs text-muted-foreground">
                      {selectedBrand.stripeCustomerId}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </SectionShell>

        <SectionShell
          title="Line items"
          description={
            selectedBrand
              ? "One row per creator engagement. Currency and tax come from the brand."
              : "Pick a brand first — currency and tax come from the brand record."
          }
        >
          {!selectedBrand ? (
            <div className="rounded-lg border border-dashed py-10 text-center">
              <p className="text-sm font-medium">No line items yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                Pick a brand above. Line items unlock once a brand is selected.
              </p>
            </div>
          ) : (
            <CampaignLineItemsTableEditable
              control={form.control as unknown as Control<FieldValues>}
              fields={fields}
              append={append}
              remove={remove}
              creators={creators satisfies CampaignTableCreator[]}
              campaignCurrency={currency}
              fxRates={fxRates}
            />
          )}
        </SectionShell>

        <StickyFooter>
          <StickyFooterStatus message={readinessMessage} />
          <div className="flex items-center gap-3">
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <div
                  className={cn(
                    "flex items-center gap-2 text-sm",
                    !brandId && "opacity-60",
                  )}
                >
                  <Switch
                    id="campaign-activate-on-save"
                    checked={field.value === "active"}
                    onCheckedChange={(checked) =>
                      field.onChange(checked ? "active" : "draft")
                    }
                  />
                  <label htmlFor="campaign-activate-on-save">
                    Activate on save
                  </label>
                </div>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (form.formState.isDirty) {
                  setDiscardOpen(true);
                } else {
                  router.push("/admin/campaigns");
                }
              }}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!ready || isPending}>
              {isPending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              {status === "active" ? "Create campaign" : "Save draft"}
            </Button>
          </div>
        </StickyFooter>
      </form>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this campaign?</AlertDialogTitle>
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

      <AlertDialog
        open={pendingBrandSwap !== null}
        onOpenChange={(o) => !o && setPendingBrandSwap(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Switch brand to{" "}
              {brands.find((b) => b.id === pendingBrandSwap?.brandId)?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The new brand uses {pendingBrandSwap?.toCurrency}, but your{" "}
              {fields.length} line item{fields.length === 1 ? " is" : "s are"}{" "}
              priced in {pendingBrandSwap?.fromCurrency}. They will be cleared.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBrandSwap}>
              Switch brand
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
