"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  adminAddLineItemAction,
  adminDeleteLineItemAction,
  adminUpdateCampaignFeeAction,
  adminUpdateLineItemAction,
} from "@/features/campaigns/actions";
import { createLineItemSchema } from "@/features/campaigns/schema";
import { formatCurrency } from "@/lib/format";

interface LineItem {
  id: string;
  description: string;
  amount: number;
  creatorId: string;
  creator: { id: string; name: string; currency: string };
  estimatedAmount: number | null;
}

interface VerifiedCreator {
  id: string;
  name: string;
}

interface LineItemsCardProps {
  campaignId: string;
  campaignCurrency: string;
  platformFeeAmount: number;
  lineItems: LineItem[];
  verifiedCreators: VerifiedCreator[];
  isDraft: boolean;
}

type LineItemFormValues = z.infer<typeof createLineItemSchema>;

function LineItemDialog({
  open,
  onOpenChange,
  campaignId,
  campaignCurrency,
  verifiedCreators,
  initialData,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  campaignCurrency: string;
  verifiedCreators: VerifiedCreator[];
  initialData?: LineItem;
}) {
  const router = useRouter();
  const isEditing = !!initialData;

  const form = useForm<LineItemFormValues>({
    resolver: zodResolver(createLineItemSchema),
    defaultValues: {
      description: initialData?.description ?? "",
      amount: initialData ? initialData.amount / 100 : 0,
      creatorId: initialData?.creatorId ?? "",
    },
  });

  const close = () => {
    form.reset();
    onOpenChange(false);
  };

  const { executeAsync: executeAdd, status: addStatus } = useAction(
    adminAddLineItemAction,
    {
      onSuccess: () => {
        toast.success("Line item added");
        close();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError || "Failed to add line item");
      },
    },
  );

  const { executeAsync: executeUpdate, status: updateStatus } = useAction(
    adminUpdateLineItemAction,
    {
      onSuccess: () => {
        toast.success("Line item updated");
        close();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError || "Failed to update line item");
      },
    },
  );

  const isSubmitting =
    addStatus === "executing" || updateStatus === "executing";

  async function onSubmit(values: LineItemFormValues) {
    if (isEditing) {
      await executeUpdate({
        lineItemId: initialData.id,
        campaignId,
        ...values,
      });
    } else {
      await executeAdd({ campaignId, ...values });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit line item" : "Add line item"}
          </DialogTitle>
          <DialogDescription>
            Line items are paid out to creators when the invoice clears.
          </DialogDescription>
        </DialogHeader>

        <form
          id="line-item-form"
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
        >
          <Controller
            name="description"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel>Description</FieldLabel>
                <Input
                  {...field}
                  placeholder="e.g. Video production"
                  autoFocus
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="creatorId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel>Creator</FieldLabel>
                <Select
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select creator" />
                  </SelectTrigger>
                  <SelectContent>
                    {verifiedCreators.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="amount"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel>Amount</FieldLabel>
                <MoneyInput
                  currency={campaignCurrency}
                  value={field.value}
                  onChange={(e) =>
                    field.onChange(e.target.value ? Number(e.target.value) : 0)
                  }
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </form>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={close}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" form="line-item-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="size-3.5 animate-spin" />}
            {isEditing ? "Save changes" : "Add line item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlatformFeeRow({
  campaignId,
  campaignCurrency,
  platformFeeAmount,
  isDraft,
}: {
  campaignId: string;
  campaignCurrency: string;
  platformFeeAmount: number;
  isDraft: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState((platformFeeAmount / 100).toFixed(2));
  const [editing, setEditing] = useState(false);

  const { executeAsync, status } = useAction(adminUpdateCampaignFeeAction, {
    onSuccess: () => {
      toast.success("Platform fee updated");
      setEditing(false);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to update fee");
    },
  });

  const isSubmitting = status === "executing";

  async function save() {
    const numeric = Number(value);
    if (Number.isNaN(numeric) || numeric < 0) {
      toast.error("Fee must be a non-negative number");
      return;
    }
    await executeAsync({ campaignId, platformFeeAmount: numeric });
  }

  return (
    <div className="flex items-center justify-between rounded-lg border border-dashed bg-muted/30 px-4 py-3">
      <div className="flex flex-col">
        <span className="text-sm font-medium">Platform fee</span>
        <span className="text-xs text-muted-foreground">
          Eggflame service fee — invoiced alongside line items
        </span>
      </div>
      {isDraft && editing ? (
        <div className="flex items-center gap-2">
          <MoneyInput
            currency={campaignCurrency}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-8 w-36"
            autoFocus
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setValue((platformFeeAmount / 100).toFixed(2));
              setEditing(false);
            }}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={save}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Check className="size-3.5" />
            )}
            Save
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <span className="font-mono font-medium tabular-nums">
            {formatCurrency(platformFeeAmount, campaignCurrency)}
          </span>
          {isDraft && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setEditing(true)}
              aria-label="Edit platform fee"
            >
              <Pencil className="size-3.5" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function LineItemsCard({
  campaignId,
  campaignCurrency,
  platformFeeAmount,
  lineItems,
  verifiedCreators,
  isDraft,
}: LineItemsCardProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LineItem | undefined>();

  const { executeAsync: executeDelete, status: deleteStatus } = useAction(
    adminDeleteLineItemAction,
    {
      onSuccess: () => {
        toast.success("Line item removed");
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError || "Failed to remove line item");
      },
    },
  );

  const isDeleting = deleteStatus === "executing";

  const lineItemsTotal = lineItems.reduce((sum, item) => sum + item.amount, 0);
  const total = lineItemsTotal + platformFeeAmount;

  const openAdd = () => {
    setEditingItem(undefined);
    setDialogOpen(true);
  };
  const openEdit = (item: LineItem) => {
    setEditingItem(item);
    setDialogOpen(true);
  };

  return (
    <SectionShell
      title="Line items"
      description={
        isDraft
          ? "Add, edit, and remove creator line items. Platform fee is editable below."
          : "Line items are locked because the campaign is no longer in draft."
      }
      action={
        isDraft ? (
          <Button type="button" variant="outline" size="sm" onClick={openAdd}>
            <Plus className="size-3.5" />
            Add line item
          </Button>
        ) : undefined
      }
    >
      {lineItems.length > 0 ? (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">
                  Description
                </th>
                <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">
                  Creator
                </th>
                <th className="text-right px-4 py-2 text-xs font-medium text-muted-foreground">
                  Amount ({campaignCurrency})
                </th>
                <th className="text-right px-4 py-2 text-xs font-medium text-muted-foreground">
                  Estimated payout
                </th>
                {isDraft && <th className="w-20 px-4 py-2" />}
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item) => (
                <tr
                  key={item.id}
                  className="border-b last:border-b-0 group/row"
                >
                  <td className="px-4 py-3">{item.description}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {item.creator.name}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatCurrency(item.amount, campaignCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                    {item.estimatedAmount != null
                      ? `≈ ${formatCurrency(item.estimatedAmount, item.creator.currency)}`
                      : "—"}
                  </td>
                  {isDraft && (
                    <td className="px-4 py-3">
                      <div className="flex gap-1 justify-end opacity-0 group-hover/row:opacity-100 transition-opacity">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit line item for ${item.creator.name}`}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={isDeleting}
                          onClick={() =>
                            executeDelete({
                              lineItemId: item.id,
                              campaignId,
                            })
                          }
                          aria-label={`Delete line item for ${item.creator.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
          No creator line items yet.
          {isDraft && " Click “Add line item” to get started."}
        </div>
      )}

      <PlatformFeeRow
        campaignId={campaignId}
        campaignCurrency={campaignCurrency}
        platformFeeAmount={platformFeeAmount}
        isDraft={isDraft}
      />

      <div className="flex justify-end gap-6 text-sm">
        <div>
          Total:{" "}
          <span className="font-mono font-semibold tabular-nums">
            {formatCurrency(total, campaignCurrency)}
          </span>
        </div>
      </div>

      {lineItems.length > 0 &&
        lineItems.some((li) => li.estimatedAmount != null) && (
          <p className="text-xs text-muted-foreground italic">
            Estimated payouts use ECB mid-market rates. Stripe applies its own
            FX when the transfer runs, so the final amount may differ.
          </p>
        )}

      <LineItemDialog
        key={editingItem?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        campaignId={campaignId}
        campaignCurrency={campaignCurrency}
        verifiedCreators={verifiedCreators}
        initialData={editingItem}
      />
    </SectionShell>
  );
}
