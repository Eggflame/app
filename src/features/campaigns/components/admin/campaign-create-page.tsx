"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { draftStorageKey } from "@/components/rich-text/draft-store";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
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
import { Switch } from "@/components/ui/switch";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import { adminCreateCampaignAction } from "@/features/campaigns/actions";
import { BrandStripeCustomerError } from "@/features/campaigns/components/admin/brand-stripe-customer-error";
import {
  CampaignLineItemsTableEditable,
  type CampaignTableCreator,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { PaymentTermsField } from "@/features/campaigns/components/admin/payment-terms-field";
import {
  campaignInvoiceTotals,
  grossCents,
  lineItemsSubtotalCents,
} from "@/features/campaigns/invoice-totals";
import {
  DEFAULT_PLATFORM_FEE_PERCENT,
  platformFeeCents,
} from "@/features/campaigns/platform-fee";
import {
  campaignDateSchema,
  createCampaignFieldsSchema,
  paymentTermsDaysSchema,
  platformFeePercentSchema,
  refineCampaignPeriod,
} from "@/features/campaigns/schema";
import { brandHasStripeCustomer } from "@/features/campaigns/stripe-customer-gate";
import { useCampaignFxRates } from "@/features/campaigns/use-campaign-fx-rates";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { awaitRedirect } from "@/lib/await-redirect";
import { formatCurrency } from "@/lib/format";
import { toCents } from "@/lib/money";
import { cn } from "@/lib/utils";

const BRIEF_DRAFT_KEY = draftStorageKey("campaign", "new", "brief");
const NOTES_DRAFT_KEY = draftStorageKey("campaign", "new", "internalNotes");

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
  paymentTerms: number | null;
}

export interface CampaignCreateCreator {
  id: string;
  name: string;
  currency: string;
  vatTreatment: VatTreatment;
  taxCountry: string | null;
  channels: { platform: ChannelPlatform }[];
}

const formSchema = createCampaignFieldsSchema
  .extend({
    brandId: z.string().min(1, "Brand is required"),
    brief: z.string(),
    internalNotes: z.string(),
    referenceId: z.string(),
    status: z.enum(["draft", "active"]),
    platformFeeAmount: z.number().min(0),
    platformFeePercent: platformFeePercentSchema.nullable(),
    paymentTermsDays: paymentTermsDaysSchema.nullable(),
    startDate: campaignDateSchema.or(z.literal("")),
    endDate: campaignDateSchema.or(z.literal("")),
    lineItems: z.array(
      z.object({
        description: z.string(),
        amount: z.number(),
        creatorId: z.string(),
      }),
    ),
  })
  .superRefine(refineCampaignPeriod);

type FormValues = z.infer<typeof formSchema>;

function emptyDefaults(): FormValues {
  return {
    name: "",
    brief: "",
    internalNotes: "",
    referenceId: "",
    brandId: "",
    status: "draft",
    platformFeeAmount: 0,
    platformFeePercent: DEFAULT_PLATFORM_FEE_PERCENT,
    paymentTermsDays: null,
    startDate: "",
    endDate: "",
    lineItems: [],
  };
}

interface CampaignCreatePageProps {
  brands: CampaignCreateBrand[];
  creators: CampaignCreateCreator[];
  locale: string;
  timeZone: string;
}

export function CampaignCreatePage({
  brands,
  creators,
  locale,
  timeZone,
}: CampaignCreatePageProps) {
  const router = useRouter();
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
  const platformFeePercent = useWatch({
    control: form.control,
    name: "platformFeePercent",
  });
  const nameValue = useWatch({ control: form.control, name: "name" }) ?? "";

  const selectedBrand = React.useMemo(
    () => brands.find((b) => b.id === brandId) ?? null,
    [brands, brandId],
  );
  const brandBlocked = Boolean(
    selectedBrand && !brandHasStripeCustomer(selectedBrand),
  );
  const currency = selectedBrand?.currency ?? "USD";
  const fxRates = useCampaignFxRates(selectedBrand ? currency : null);
  const brandVatTreatment = React.useMemo(
    () =>
      deriveBrandVatTreatment({
        billingAddress: selectedBrand?.billingAddress ?? null,
      }),
    [selectedBrand],
  );

  const lines = lineItemsValue.map((li) => ({
    amountCents: toCents(Number(li.amount) || 0),
    vatTreatment:
      creators.find((c) => c.id === li.creatorId)?.vatTreatment ?? "none",
  }));
  const totals = campaignInvoiceTotals({
    lines,
    platformFeeAmount: platformFeeCents({
      subtotalCents: lineItemsSubtotalCents(lines),
      platformFeePercent,
      platformFeeAmount: toCents(Number(platformFeeValue) || 0),
    }),
  });
  const totalCents = grossCents(totals.total, brandVatTreatment);

  const [formError, setFormError] = React.useState<string | null>(null);

  const { executeAsync, status: actionStatus } = useAction(
    adminCreateCampaignAction,
  );

  const isPending = actionStatus === "executing";

  // Validation gates: draft = name + brand; activate adds a creator line item and a positive total.
  const draftReady = nameValue.length >= 1 && Boolean(brandId);
  const hasLineItems = lineItemsValue.length > 0;
  const allLineItemsValid = lineItemsValue.every(
    (li) => li.description.trim() !== "" && li.amount > 0 && li.creatorId,
  );
  const activateReady =
    draftReady && hasLineItems && allLineItemsValid && totalCents > 0;
  const ready =
    (status === "active" ? activateReady : draftReady) && !brandBlocked;

  const readinessMessage = (() => {
    if (brandBlocked) return "Resolve the brand's billing setup to continue.";
    if (status !== "active") {
      return draftReady
        ? "Saved as a draft. Its Stripe draft invoice stays unsent, no creator payouts."
        : "Add a name and pick a brand to save as draft.";
    }
    if (!brandId) return "Pick a brand to activate.";
    if (!hasLineItems) return "Add at least one creator line item to activate.";
    if (!allLineItemsValid) {
      const broken = lineItemsValue.filter(
        (li) => !li.description.trim() || li.amount <= 0 || !li.creatorId,
      ).length;
      return `Resolve ${broken} line item issue${broken === 1 ? "" : "s"} to activate.`;
    }
    if (totalCents <= 0) return "Total must be above zero to activate.";
    return `Will create a draft Stripe invoice for ${selectedBrand?.name ?? "this brand"} for ${formatCurrency(
      totalCents,
      currency,
    )}.`;
  })();

  async function onSubmit(values: FormValues) {
    setFormError(null);
    const outcome = await awaitRedirect(
      executeAsync({
        brandId: values.brandId,
        name: values.name,
        brief: values.brief || undefined,
        internalNotes: values.internalNotes || undefined,
        referenceId: values.referenceId || undefined,
        status: values.status,
        platformFeeAmount: values.platformFeeAmount,
        platformFeePercent: values.platformFeePercent,
        paymentTermsDays: values.paymentTermsDays,
        startDate: values.startDate || null,
        endDate: values.endDate || null,
        lineItems: values.lineItems.length
          ? values.lineItems.map((li) => ({
              description: li.description,
              amount: li.amount,
              creatorId: li.creatorId,
            }))
          : undefined,
      }),
    );
    if (outcome.redirected) {
      hasSubmittedRef.current = true;
      clearRichTextDraft(BRIEF_DRAFT_KEY);
      clearRichTextDraft(NOTES_DRAFT_KEY);
      toast.success(
        values.status === "active"
          ? "Campaign created and activated"
          : "Campaign saved as draft",
      );
      return;
    }
    setFormError(outcome.result.serverError ?? "Failed to create campaign");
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
    selectBrand(nextBrandId);
  }

  function selectBrand(nextBrandId: string) {
    form.setValue("brandId", nextBrandId, { shouldDirty: true });
  }

  function confirmBrandSwap() {
    if (!pendingBrandSwap) return;
    selectBrand(pendingBrandSwap.brandId);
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

        <SectionShell title="Details">
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="name" required>
                    Campaign name
                  </FieldLabel>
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
                  <FieldLabel>Brief</FieldLabel>
                  <RichTextEditor
                    defaultMarkdown={field.value ?? ""}
                    onMarkdownChange={field.onChange}
                    draftKey={BRIEF_DRAFT_KEY}
                    placeholder="What is this campaign about?"
                  />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="referenceId"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="referenceId">Reference</FieldLabel>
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="startDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="startDate">Start date</FieldLabel>
                    <Input
                      id="startDate"
                      type="date"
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
                name="endDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="endDate">End date</FieldLabel>
                    <Input
                      id="endDate"
                      type="date"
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
            <Controller
              control={form.control}
              name="paymentTermsDays"
              render={({ field, fieldState }) => (
                <PaymentTermsField
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  error={fieldState.error?.message}
                  brand={selectedBrand}
                  locale={locale}
                  timeZone={timeZone}
                />
              )}
            />
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Brand"
          description="Pick the customer for this campaign."
        >
          <div className="space-y-6">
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
                {brandBlocked && (
                  <BrandStripeCustomerError
                    organizationId={selectedBrand.organizationId}
                  />
                )}
              </div>
            )}
          </div>
        </SectionShell>

        <SectionShell
          title="Line items"
          description={
            selectedBrand
              ? `One row per creator engagement, billed in ${currency}. Tax comes from the brand.`
              : "Pick a brand first. Currency and tax come from the brand record."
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
              control={form.control}
              fields={fields}
              append={append}
              remove={remove}
              creators={creators satisfies CampaignTableCreator[]}
              campaignCurrency={currency}
              fxRates={fxRates}
              brandVatTreatment={brandVatTreatment}
            />
          )}
        </SectionShell>

        <SectionShell title="Internal notes">
          <Controller
            control={form.control}
            name="internalNotes"
            render={({ field }) => (
              <Field>
                <RichTextEditor
                  defaultMarkdown={field.value ?? ""}
                  onMarkdownChange={field.onChange}
                  draftKey={NOTES_DRAFT_KEY}
                  placeholder="Notes for the team. Never shown to brands or creators."
                />
              </Field>
            )}
          />
        </SectionShell>

        {formError && <FieldError>{formError}</FieldError>}

        <FormShell
          statusMessage={readinessMessage}
          isDirty={form.formState.isDirty}
          discardTitle="Discard this campaign?"
          discardDescription="Your changes haven't been saved. This can't be undone."
          onDiscard={() => router.push("/admin/campaigns")}
          submitLabel={status === "active" ? "Create campaign" : "Save draft"}
          submitDisabled={!ready || isPending}
          submitPending={isPending}
        >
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
        </FormShell>
      </form>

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
