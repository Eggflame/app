"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import {
  Controller,
  type Resolver,
  useFieldArray,
  useForm,
} from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SpinnerIcon } from "@/components/icons";
import {
  clearRichTextDraft,
  draftStorageKey,
} from "@/components/rich-text/draft-store";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DatePicker } from "@/components/shared/date-picker";
import { FormShell } from "@/components/shared/form-shell";
import { NameInput } from "@/components/shared/name-input";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
import type { getAllBrands } from "@/features/brands/db";
import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions";
import { BrandStripeCustomerError } from "@/features/campaigns/components/admin/brand-stripe-customer-error";
import {
  CampaignLineItemsTableEditable,
  type CampaignTableCreator,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { CAMPAIGN_DESTINATION_HELP } from "@/features/campaigns/components/admin/campaign-settlement/campaign-editor-values";
import { DeleteDraftDialog } from "@/features/campaigns/components/admin/delete-draft-dialog";
import { PaymentTermsField } from "@/features/campaigns/components/admin/payment-terms-field";
import {
  amountLimitMessage,
  campaignDateSchema,
  campaignDestinationSchema,
  formatCampaignDateInput,
  paymentTermsDaysSchema,
  updateCampaignSchema,
} from "@/features/campaigns/schema";
import { brandHasStripeCustomer } from "@/features/campaigns/stripe-customer-gate";
import { useCampaignFxRates } from "@/features/campaigns/use-campaign-fx-rates";
import { paymentTermsDaysFor } from "@/features/invoices/payment-terms";
import type { Campaign } from "@/generated/prisma/client";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { formatCurrency } from "@/lib/format";
import { asCents, type Cents, toMajor } from "@/lib/money";
import { whenSucceeded } from "@/lib/when-succeeded";

type BrandWithOrg = {
  paymentTerms: number | null;
  organization: { name: string };
};

const schema = updateCampaignSchema.safeExtend({
  brandId: z.string(),
  id: z.string(),
  paymentTermsDays: paymentTermsDaysSchema.nullable(),
  targetDate: campaignDateSchema.nullable().or(z.literal("")),
  destinationUrl: campaignDestinationSchema.or(z.literal("")),
});

type FormValues = z.infer<typeof schema>;

interface EditCampaignFormProps {
  initialData: Campaign & { brand: BrandWithOrg | null };
  brands: Awaited<ReturnType<typeof getAllBrands>>;
  creators: CampaignTableCreator[];
  lineItems: {
    id: string;
    description: string;
    amount: Cents;
    creatorId: string;
  }[];
  fxRates: Record<string, number> | null;
  brandName: string;
  invoiceTotal: Cents;
  brandVatTreatment: BrandVatTreatment;
  locale: string;
  timeZone: string;
}

const FORM_ID = "edit-campaign-form";

export function EditCampaignForm({
  initialData,
  brands,
  creators,
  lineItems,
  fxRates,
  brandName,
  invoiceTotal,
  brandVatTreatment,
  locale,
  timeZone,
}: EditCampaignFormProps) {
  const defaultValues: FormValues = React.useMemo(
    () => ({
      id: initialData.id,
      brandId: initialData.brandId,
      name: initialData.name,
      brief: initialData.brief || "",
      internalNotes: initialData.internalNotes || "",
      referenceId: initialData.referenceId || "",
      platformFeeAmount: toMajor(asCents(initialData.platformFeeAmount)),
      platformFeePercent: initialData.platformFeePercent,
      paymentTermsDays: initialData.paymentTermsDays,
      targetDate: formatCampaignDateInput(initialData.targetDate),
      destinationUrl: initialData.destinationUrl ?? "",
      lineItems: lineItems.map((li) => ({
        id: li.id,
        description: li.description,
        amount: toMajor(li.amount),
        creatorId: li.creatorId,
      })),
    }),
    [initialData, lineItems],
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues,
    mode: "onBlur",
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "lineItems",
  });

  const watchedBrandId = form.watch("brandId");
  const selectedBrand = React.useMemo(
    () => brands.find((brand) => brand.id === watchedBrandId),
    [brands, watchedBrandId],
  );
  const currency = selectedBrand?.currency ?? initialData.currency;
  const selectedBrandName = selectedBrand?.name ?? brandName;
  const termsBrand = selectedBrand ?? initialData.brand;
  const effectivePaymentTerms = paymentTermsDaysFor(
    { paymentTermsDays: form.watch("paymentTermsDays") },
    termsBrand,
  );
  const vatTreatment = selectedBrand?.vatTreatment ?? brandVatTreatment;
  const savedCurrency = currency === initialData.currency;
  const liveFxRates = useCampaignFxRates(savedCurrency ? null : currency);
  const currentFxRates = savedCurrency ? fxRates : liveFxRates;
  const brandBlocked =
    initialData.status === "draft" &&
    Boolean(selectedBrand && !brandHasStripeCustomer(selectedBrand));

  const briefDraftKey = draftStorageKey("campaign", initialData.id, "brief");
  const notesDraftKey = draftStorageKey(
    "campaign",
    initialData.id,
    "internalNotes",
  );
  const draftBaseline = initialData.updatedAt.getTime();
  const [editorResetKey, setEditorResetKey] = React.useState(0);
  const [formError, setFormError] = React.useState<string | null>(null);

  const { executeAsync, status } = useAction(adminUpdateCampaignAction, {
    onExecute: () => {
      setFormError(null);
    },
    onSuccess: () => {
      form.reset(form.getValues());
      clearRichTextDraft(briefDraftKey);
      clearRichTextDraft(notesDraftKey);
      setEditorResetKey((key) => key + 1);
    },
    onError: ({ error }) => {
      setFormError(error.serverError ?? "Failed to update campaign");
    },
  });

  function onSubmit(values: FormValues) {
    const { id, brandId, targetDate, destinationUrl, ...data } = values;
    void whenSucceeded(
      executeAsync({
        id,
        brandId,
        data: {
          ...data,
          targetDate: targetDate || null,
          destinationUrl: destinationUrl || null,
        },
      }),
      () => toast.success("Campaign updated successfully"),
    );
  }

  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;
  const isSubmitting = status === "executing";
  const hasLineItems = fields.length > 0;
  const amountProblem = amountLimitMessage(
    {
      lineItems: form.watch("lineItems"),
      platformFeeAmount: form.watch("platformFeeAmount"),
      platformFeePercent: form.watch("platformFeePercent"),
    },
    vatTreatment,
  );
  const activatable =
    hasLineItems &&
    invoiceTotal > 0 &&
    isValid &&
    !brandBlocked &&
    !amountProblem;

  useDirtyGuard(isDirty);

  function discardChanges() {
    clearRichTextDraft(briefDraftKey);
    clearRichTextDraft(notesDraftKey);
    form.reset(defaultValues);
    setEditorResetKey((key) => key + 1);
  }

  return (
    <div className="space-y-6">
      <form
        id={FORM_ID}
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-8"
      >
        <SectionShell title="Details">
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="brandId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="brand" required>
                      Brand
                    </FieldLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                      disabled={initialData.status !== "draft"}
                    >
                      <SelectTrigger id="brand">
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {brands.map((brand) => (
                          <SelectItem key={brand.id} value={brand.id}>
                            {brand.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError errors={[fieldState.error]} />
                    {brandBlocked && selectedBrand && (
                      <BrandStripeCustomerError
                        organizationId={selectedBrand.organizationId}
                      />
                    )}
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="name">Campaign name</FieldLabel>
                    <NameInput id="name" {...field} />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="brief"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Brief</FieldLabel>
                    <RichTextEditor
                      label="Brief"
                      key={editorResetKey}
                      defaultMarkdown={field.value ?? ""}
                      onMarkdownChange={field.onChange}
                      draftKey={briefDraftKey}
                      draftBaseline={draftBaseline}
                      placeholder="What is this campaign about?"
                      collapsible
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="referenceId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="referenceId">Reference ID</FieldLabel>
                    <Input
                      {...field}
                      id="referenceId"
                      value={field.value || ""}
                      placeholder="e.g. PO-2024-001"
                      className="max-w-sm"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="targetDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="targetDate">
                      Target go-live date
                    </FieldLabel>
                    <DatePicker
                      id="targetDate"
                      label="Target go-live date"
                      className="max-w-48"
                      clearable
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="destinationUrl"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="destinationUrl">
                      Campaign destination
                    </FieldLabel>
                    <Input
                      {...field}
                      id="destinationUrl"
                      type="text"
                      inputMode="url"
                      value={field.value ?? ""}
                      placeholder="https://brand.com/launch"
                      className="max-w-md"
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    <FieldDescription>
                      {CAMPAIGN_DESTINATION_HELP}
                    </FieldDescription>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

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
                    brand={termsBrand}
                    locale={locale}
                    timeZone={timeZone}
                  />
                )}
              />
            </FieldGroup>
          </FieldSet>
        </SectionShell>

        <SectionShell
          title="Line items"
          description={`One row per creator engagement, billed in ${currency}. Tax comes from the brand.`}
        >
          <CampaignLineItemsTableEditable
            control={form.control}
            fields={fields}
            append={append}
            remove={remove}
            creators={creators}
            campaignCurrency={currency}
            fxRates={currentFxRates}
            brandVatTreatment={vatTreatment}
          />
        </SectionShell>

        <SectionShell title="Internal notes">
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="internalNotes"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <RichTextEditor
                      label="Internal notes"
                      key={editorResetKey}
                      defaultMarkdown={field.value ?? ""}
                      onMarkdownChange={field.onChange}
                      draftKey={notesDraftKey}
                      draftBaseline={draftBaseline}
                      placeholder="Notes for the team. Never shown to brands or creators."
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </FieldGroup>
          </FieldSet>
        </SectionShell>
      </form>

      {formError && <FieldError>{formError}</FieldError>}

      {isDirty ? (
        <FormShell
          isDirty
          statusMessage={amountProblem ?? undefined}
          discardTitle="Discard changes?"
          discardDescription="Your changes haven't been saved. This will revert the form to the last saved state."
          onDiscard={discardChanges}
          discardDisabled={isSubmitting}
          submitLabel="Save changes"
          submitDisabled={
            !isValid || isSubmitting || brandBlocked || Boolean(amountProblem)
          }
          submitPending={isSubmitting}
          submitFormId={FORM_ID}
        />
      ) : activatable ? (
        <ActivateOrDeleteFooter
          campaignId={initialData.id}
          brandId={initialData.brandId}
          brandName={selectedBrandName}
          paymentTerms={effectivePaymentTerms}
          invoiceTotal={invoiceTotal}
          currency={currency}
        />
      ) : (
        <FormShell
          isDirty={false}
          statusMessage={
            amountProblem ??
            (hasLineItems
              ? undefined
              : "Add at least one creator line item to activate.")
          }
          onDiscard={discardChanges}
          discardDisabled
          submitLabel="Save changes"
          submitDisabled
          submitPending={false}
          submitFormId={FORM_ID}
        />
      )}
    </div>
  );
}

function ActivateOrDeleteFooter({
  campaignId,
  brandId,
  brandName,
  paymentTerms,
  invoiceTotal,
  currency,
}: {
  campaignId: string;
  brandId: string;
  brandName: string;
  paymentTerms: number;
  invoiceTotal: Cents;
  currency: string;
}) {
  const transition = useAction(adminTransitionCampaignStatusAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update campaign status"),
  });
  const pending = transition.isPending;

  async function activate() {
    const result = await transition.executeAsync({
      campaignId,
      newStatus: "active",
    });
    if (result.data) toast.success("Campaign activated");
  }

  return (
    <StickyFooter variant="actions">
      <StickyFooterStatus />
      <div className="flex items-center gap-2">
        <DeleteDraftDialog
          campaignId={campaignId}
          brandId={brandId}
          trigger={<Button variant="secondary">Delete draft</Button>}
        />
        <ConfirmDialog
          title="Activate campaign?"
          description={`This finalizes and sends the existing ${formatCurrency(invoiceTotal, currency)} Stripe draft invoice to ${brandName} (${paymentTerms}-day terms) and seeds pending payouts for each creator.`}
          confirmLabel="Activate"
          onConfirm={activate}
          isPending={pending}
          trigger={
            <Button disabled={pending}>
              {pending && <SpinnerIcon className="size-4 animate-spin" />}
              Activate campaign
            </Button>
          }
        />
      </div>
    </StickyFooter>
  );
}
