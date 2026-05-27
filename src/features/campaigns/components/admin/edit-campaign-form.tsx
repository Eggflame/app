"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import {
  type Control,
  Controller,
  type FieldValues,
  type Resolver,
  useFieldArray,
  useForm,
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
import { Textarea } from "@/components/ui/textarea";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import {
  CampaignLineItemsTableEditable,
  CampaignLineItemsTablePreview,
  type CampaignTableCreator,
  type LineItemPreviewRow,
} from "@/features/campaigns/components/admin/campaign-line-items-table";
import { updateCampaignSchema } from "@/features/campaigns/schema";
import type { Campaign } from "@/generated/prisma/client";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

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
  previewRows: LineItemPreviewRow[];
  fxRates: Record<string, number> | null;
}

const FORM_ID = "edit-campaign-form";

export function EditCampaignForm({
  initialData,
  brands,
  creators,
  lineItems,
  previewRows,
  fxRates,
}: EditCampaignFormProps) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const isDraft = initialData.status === "draft";

  const defaultValues: FormValues = React.useMemo(
    () => ({
      id: initialData.id,
      brandId: initialData.brandId,
      name: initialData.name,
      brief: initialData.brief || "",
      referenceId: initialData.referenceId || "",
      platformFeeAmount: initialData.platformFeeAmount / 100,
      lineItems: lineItems.map((li) => ({
        id: li.id,
        description: li.description,
        amount: li.amount / 100,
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

  const { execute, status } = useAction(adminUpdateCampaignAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      toast.success("Campaign updated successfully");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update campaign");
    },
  });

  function onSubmit(values: FormValues) {
    const { id, brandId, ...data } = values;
    execute({
      id,
      organizationId: brandId,
      data,
    });
  }

  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;
  const isSubmitting = status === "executing";

  useDirtyGuard(isDirty && isDraft);

  function handleDiscard() {
    form.reset(defaultValues);
    setDiscardOpen(false);
  }

  // Preview mode: campaign is no longer a draft, so render a read-only view.
  // No form, no sticky footer, no inputs — the invoice is already out, the
  // numbers are locked.
  if (!isDraft) {
    return (
      <div className="space-y-6 pb-12">
        <SectionShell title="Details" description="Campaign details.">
          <DetailGrid
            brandName={initialData.brand?.organization.name ?? "—"}
            name={initialData.name}
            brief={initialData.brief}
            referenceId={initialData.referenceId}
          />
        </SectionShell>

        <SectionShell title="Line items" description="Creator engagements.">
          <CampaignLineItemsTablePreview
            rows={previewRows}
            campaignCurrency={initialData.currency}
            platformFeeAmountCents={initialData.platformFeeAmount}
          />
        </SectionShell>
      </div>
    );
  }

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
                    <FieldLabel>Brand</FieldLabel>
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
                    <Textarea {...field} value={field.value || ""} />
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
            control={form.control as unknown as Control<FieldValues>}
            fields={fields}
            append={append}
            remove={remove}
            creators={creators}
            campaignCurrency={initialData.currency}
            fxRates={fxRates}
          />
        </SectionShell>
      </form>

      <StickyFooter>
        <StickyFooterStatus
          message={isDirty ? "You have unsaved changes" : "No unsaved changes"}
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDiscardOpen(true)}
            disabled={!isDirty || isSubmitting}
          >
            Discard
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            disabled={!isDirty || !isValid || isSubmitting}
          >
            {isSubmitting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </StickyFooter>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This will revert the form to
              the last saved state.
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

function DetailGrid({
  brandName,
  name,
  brief,
  referenceId,
}: {
  brandName: string;
  name: string;
  brief: string | null;
  referenceId: string | null;
}) {
  return (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <PreviewField label="Brand" value={brandName} />
      <PreviewField label="Campaign name" value={name} />
      <PreviewField
        label="Reference ID"
        value={referenceId || "—"}
        className="font-mono"
      />
      <PreviewField
        label="Brief"
        value={brief || "—"}
        className="sm:col-span-2 whitespace-pre-wrap"
      />
    </dl>
  );
}

function PreviewField({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </dt>
      <dd className={`mt-1 text-sm ${className ?? ""}`}>{value}</dd>
    </div>
  );
}
