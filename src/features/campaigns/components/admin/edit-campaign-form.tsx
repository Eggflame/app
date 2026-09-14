"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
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
import { draftStorageKey } from "@/components/rich-text/draft-store";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormShell } from "@/components/shared/form-shell";
import { Button } from "@/components/ui/button";
import {
  Field,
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions";
import {
  CampaignLineItemsTableEditable,
  type CampaignTableCreator,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { updateCampaignSchema } from "@/features/campaigns/schema";
import type { Campaign } from "@/generated/prisma/client";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { formatCurrency } from "@/lib/format";
import { toMajor } from "@/lib/money";

type BrandWithOrg = {
  paymentTerms: number | null;
  organization: { name: string };
};

const schema = updateCampaignSchema.extend({
  brandId: z.string(),
  id: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface EditCampaignFormProps {
  initialData: Campaign & { brand: BrandWithOrg | null };
  brands: { id: string; name: string }[];
  creators: CampaignTableCreator[];
  lineItems: {
    id: string;
    description: string;
    amount: number;
    creatorId: string;
  }[];
  fxRates: Record<string, number> | null;
  brandName: string;
  paymentTerms: number;
  invoiceTotal: number;
}

const FORM_ID = "edit-campaign-form";

export function EditCampaignForm({
  initialData,
  brands,
  creators,
  lineItems,
  fxRates,
  brandName,
  paymentTerms,
  invoiceTotal,
}: EditCampaignFormProps) {
  const defaultValues: FormValues = React.useMemo(
    () => ({
      id: initialData.id,
      brandId: initialData.brandId,
      name: initialData.name,
      brief: initialData.brief || "",
      internalNotes: initialData.internalNotes || "",
      referenceId: initialData.referenceId || "",
      platformFeeAmount: toMajor(initialData.platformFeeAmount),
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

  const briefDraftKey = draftStorageKey("campaign", initialData.id, "brief");
  const notesDraftKey = draftStorageKey(
    "campaign",
    initialData.id,
    "internalNotes",
  );
  const draftBaseline = initialData.updatedAt.getTime();
  const [editorResetKey, setEditorResetKey] = React.useState(0);

  const { execute, status } = useAction(adminUpdateCampaignAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      clearRichTextDraft(briefDraftKey);
      clearRichTextDraft(notesDraftKey);
      toast.success("Campaign updated successfully");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update campaign");
    },
  });

  function onSubmit(values: FormValues) {
    const { id, brandId, ...data } = values;
    execute({
      id,
      brandId,
      data,
    });
  }

  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;
  const isSubmitting = status === "executing";

  useDirtyGuard(isDirty);

  return (
    <div className="space-y-6 pb-32">
      <form
        id={FORM_ID}
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-8"
      >
        <SectionShell
          title="Details"
          description="Update campaign details and settings."
        >
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="brandId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel required>Brand</FieldLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      disabled
                    >
                      <SelectTrigger>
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
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Campaign name</FieldLabel>
                    <Input {...field} />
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
                    <FieldLabel>Reference ID</FieldLabel>
                    <Input
                      {...field}
                      value={field.value || ""}
                      placeholder="e.g. PO-2024-001"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </FieldGroup>
          </FieldSet>
        </SectionShell>

        <SectionShell
          title="Line items"
          description="One row per creator engagement. Platform fee is editable below."
        >
          <CampaignLineItemsTableEditable
            control={form.control}
            fields={fields}
            append={append}
            remove={remove}
            creators={creators}
            campaignCurrency={initialData.currency}
            fxRates={fxRates}
          />
        </SectionShell>

        <SectionShell
          title="Internal notes"
          description="Optional. Only visible to admins."
        >
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="internalNotes"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <RichTextEditor
                      key={editorResetKey}
                      defaultMarkdown={field.value ?? ""}
                      onMarkdownChange={field.onChange}
                      draftKey={notesDraftKey}
                      draftBaseline={draftBaseline}
                      placeholder="Add a note"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </FieldGroup>
          </FieldSet>
        </SectionShell>
      </form>

      {isDirty ? (
        <FormShell
          isDirty={isDirty}
          discardTitle="Discard changes?"
          discardDescription="Your changes haven't been saved. This will revert the form to the last saved state."
          onDiscard={() => {
            clearRichTextDraft(briefDraftKey);
            clearRichTextDraft(notesDraftKey);
            form.reset(defaultValues);
            setEditorResetKey((key) => key + 1);
          }}
          discardDisabled={isSubmitting}
          submitLabel="Save changes"
          submitDisabled={!isValid || isSubmitting}
          submitPending={isSubmitting}
          submitFormId={FORM_ID}
        />
      ) : (
        <ActivateCampaignFooter
          campaignId={initialData.id}
          brandName={brandName}
          paymentTerms={paymentTerms}
          invoiceTotal={invoiceTotal}
          currency={initialData.currency}
          hasLineItems={fields.length > 0}
        />
      )}
    </div>
  );
}

function ActivateCampaignFooter({
  campaignId,
  brandName,
  paymentTerms,
  invoiceTotal,
  currency,
  hasLineItems,
}: {
  campaignId: string;
  brandName: string;
  paymentTerms: number;
  invoiceTotal: number;
  currency: string;
  hasLineItems: boolean;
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
      {hasLineItems ? (
        <ConfirmDialog
          title="Activate campaign?"
          description={`This creates and sends a ${formatCurrency(invoiceTotal, currency)} Stripe invoice to ${brandName} (${paymentTerms}-day terms) and seeds pending payouts for each creator.`}
          confirmLabel="Activate"
          onConfirm={activate}
          isPending={pending}
          trigger={
            <Button disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Activate campaign
            </Button>
          }
        />
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button disabled>Activate campaign</Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>Add at least one line item first</TooltipContent>
        </Tooltip>
      )}
    </StickyFooter>
  );
}
