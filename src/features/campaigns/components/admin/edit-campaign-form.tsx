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
import { draftStorageKey } from "@/components/rich-text/draft-store";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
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
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import {
  CampaignLineItemsTableEditable,
  type CampaignTableCreator,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { updateCampaignSchema } from "@/features/campaigns/schema";
import type { Campaign } from "@/generated/prisma/client";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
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
}

const FORM_ID = "edit-campaign-form";

export function EditCampaignForm({
  initialData,
  brands,
  creators,
  lineItems,
  fxRates,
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

      <FormShell
        statusMessage={
          isDirty ? "You have unsaved changes" : "No unsaved changes"
        }
        isDirty={isDirty}
        discardTitle="Discard changes?"
        discardDescription="Your changes haven't been saved. This will revert the form to the last saved state."
        onDiscard={() => {
          clearRichTextDraft(briefDraftKey);
          clearRichTextDraft(notesDraftKey);
          form.reset(defaultValues);
          setEditorResetKey((key) => key + 1);
        }}
        discardDisabled={!isDirty || isSubmitting}
        submitLabel="Save changes"
        submitDisabled={!isDirty || !isValid || isSubmitting}
        submitPending={isSubmitting}
        submitFormId={FORM_ID}
      />
    </div>
  );
}
