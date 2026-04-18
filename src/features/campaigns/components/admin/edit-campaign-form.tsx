"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions";
import { updateCampaignSchema } from "@/features/campaigns/schemas";
import { formatCurrency } from "@/lib/format";
import {
  type CampaignStatus,
  getNextStatuses,
} from "@/features/campaigns/status";
import type { Campaign } from "@/generated/prisma/client";

type BrandWithOrg = {
  paymentTerms: number | null;
  organization: { name: string };
};

const schema = updateCampaignSchema.extend({
  brandId: z.string(),
  id: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface LineItemSummary {
  id: string;
  description: string;
  amount: number;
  creatorId: string | null;
  creator: { id: string; organization: { name: string } } | null;
}

interface EditCampaignFormProps {
  initialData: Campaign & { brand: BrandWithOrg | null };
  brands: { id: string; name: string }[];
  lineItems?: LineItemSummary[];
}


export function EditCampaignForm({
  initialData,
  brands,
  lineItems = [],
}: EditCampaignFormProps) {
  const router = useRouter();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      id: initialData.id,
      brandId: initialData.brandId,
      name: initialData.name,
      brief: initialData.brief || "",
      referenceId: initialData.referenceId || "",
    },
  });

  const { execute, status } = useAction(adminUpdateCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign updated successfully");
      router.refresh();
      router.push("/admin/campaigns");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update campaign");
    },
  });

  const { execute: executeTransition, status: transitionStatus } = useAction(
    adminTransitionCampaignStatusAction,
    {
      onSuccess: () => {
        toast.success("Campaign status updated");
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError || "Failed to update campaign status");
      },
    },
  );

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
  const isTransitioning = transitionStatus === "executing";
  const nextStatuses = getNextStatuses(initialData.status as CampaignStatus);
  const isDraft = initialData.status === "draft";

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <Card>
        <CardHeader>
          <CardTitle>Edit Campaign</CardTitle>
          <CardDescription>
            Update campaign details and settings.
          </CardDescription>
        </CardHeader>
        <CardContent>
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
                    <FieldLabel>Campaign Name</FieldLabel>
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
                      disabled={!isDraft}
                    />
                    {!isDraft && (
                      <p className="text-xs text-muted-foreground">
                        Reference ID is locked after the campaign leaves draft.
                      </p>
                    )}
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </FieldGroup>
          </FieldSet>
        </CardContent>
        <CardFooter className="border-t px-6 py-4">
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {initialData.status}
              </Badge>
              {nextStatuses.map((nextStatus) =>
                nextStatus === "active" ? (
                  <ActivateDialog
                    key={nextStatus}
                    campaign={initialData}
                    lineItems={lineItems}
                    onConfirm={() =>
                      executeTransition({
                        campaignId: initialData.id,
                        newStatus: "active",
                      })
                    }
                    isPending={isTransitioning}
                  />
                ) : (
                  <ConfirmDialog
                    key={nextStatus}
                    title="Change campaign status"
                    description={`Are you sure you want to transition this campaign from "${initialData.status}" to "${nextStatus}"? This action cannot be undone.`}
                    confirmLabel={`Move to ${nextStatus}`}
                    onConfirm={() =>
                      executeTransition({
                        campaignId: initialData.id,
                        newStatus: nextStatus as CampaignStatus,
                      })
                    }
                    isPending={isTransitioning}
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="capitalize"
                      >
                        Move to {nextStatus}
                      </Button>
                    }
                  />
                ),
              )}
            </div>
            <Button
              type="submit"
              disabled={!isDirty || !isValid || isSubmitting}
              size="sm"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </CardFooter>
      </Card>
    </form>
  );
}

function ActivateDialog({
  campaign,
  lineItems,
  onConfirm,
  isPending,
}: {
  campaign: Campaign & { brand: BrandWithOrg | null };
  lineItems: LineItemSummary[];
  onConfirm: () => void;
  isPending: boolean;
}) {
  const totalAmount = lineItems.reduce((sum, li) => sum + li.amount, 0);
  const creatorItems = lineItems.filter((li) => li.creatorId);
  const feeItems = lineItems.filter((li) => !li.creatorId);
  const hasLineItems = lineItems.length > 0;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Activate Campaign
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Activate Campaign</AlertDialogTitle>
        </AlertDialogHeader>

        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            This will create a Stripe invoice for the brand and set up pending
            payouts for each creator. This action cannot be undone.
          </p>

          <Separator />

          <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Brand
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.organization.name ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Payment Terms
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.paymentTerms ?? 30} days
              </dd>
            </div>
            {campaign.referenceId && (
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Reference ID
                </dt>
                <dd className="mt-0.5 font-medium font-mono">
                  {campaign.referenceId}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Invoice Total
              </dt>
              <dd className="mt-0.5 font-semibold font-mono">
                {hasLineItems ? formatCurrency(totalAmount) : "—"}
              </dd>
            </div>
          </dl>

          {hasLineItems && (
            <>
              <Separator />
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Line Items
                </p>
                <ul className="space-y-1">
                  {creatorItems.map((li) => (
                    <li
                      key={li.id}
                      className="flex items-center justify-between"
                    >
                      <span>
                        {li.description}{" "}
                        <span className="text-muted-foreground">
                          — {li.creator?.organization.name}
                        </span>
                      </span>
                      <span className="font-mono text-xs">
                        {formatCurrency(li.amount)}
                      </span>
                    </li>
                  ))}
                  {feeItems.map((li) => (
                    <li
                      key={li.id}
                      className="flex items-center justify-between text-muted-foreground"
                    >
                      <span>{li.description} (platform fee)</span>
                      <span className="font-mono text-xs">
                        {formatCurrency(li.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {!hasLineItems && (
            <p className="text-destructive text-xs font-medium">
              This campaign has no line items and cannot be activated.
            </p>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={isPending || !hasLineItems}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Activate & Send Invoice
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
