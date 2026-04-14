"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
  adminUpdateLineItemAction,
} from "@/features/campaigns/actions";
import { createLineItemSchema } from "@/features/campaigns/schemas";

function formatCurrency(amountCents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
  }).format(amountCents / 100);
}

interface LineItem {
  id: string;
  description: string;
  amount: number;
  creatorId: string | null;
  creator: { id: string; name: string } | null;
}

interface VerifiedCreator {
  id: string;
  name: string;
}

interface LineItemsCardProps {
  campaignId: string;
  lineItems: LineItem[];
  verifiedCreators: VerifiedCreator[];
  isDraft: boolean;
}

const NO_CREATOR = "__none__";

type LineItemFormValues = z.infer<typeof createLineItemSchema>;

function LineItemForm({
  campaignId,
  verifiedCreators,
  initialData,
  onCancel,
}: {
  campaignId: string;
  verifiedCreators: VerifiedCreator[];
  initialData?: LineItem;
  onCancel: () => void;
}) {
  const router = useRouter();
  const isEditing = !!initialData;

  const form = useForm<LineItemFormValues>({
    resolver: zodResolver(createLineItemSchema),
    defaultValues: {
      description: initialData?.description ?? "",
      amount: initialData ? initialData.amount / 100 : 0,
      creatorId: initialData?.creatorId ?? null,
    },
  });

  const { executeAsync: executeAdd, status: addStatus } = useAction(
    adminAddLineItemAction,
    {
      onSuccess: () => {
        toast.success("Line item added");
        onCancel();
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
        onCancel();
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
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="border rounded-lg p-4 space-y-3 bg-muted/30"
    >
      <Controller
        name="description"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid} className="gap-1.5">
            <FieldLabel className="text-xs text-muted-foreground">
              Description
            </FieldLabel>
            <Input
              {...field}
              placeholder="e.g. Video production"
              className="h-8 text-sm"
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <Controller
          name="amount"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Amount (EUR)
              </FieldLabel>
              <Input
                type="number"
                step="0.01"
                value={field.value}
                onChange={(e) =>
                  field.onChange(e.target.value ? Number(e.target.value) : 0)
                }
                placeholder="0.00"
                className="h-8 text-sm"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Controller
          name="creatorId"
          control={form.control}
          render={({ field }) => (
            <Field className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Creator (optional)
              </FieldLabel>
              <Select
                value={field.value ?? NO_CREATOR}
                onValueChange={(v) =>
                  field.onChange(v === NO_CREATOR ? null : v)
                }
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="No creator" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CREATOR}>No creator (fee)</SelectItem>
                  {verifiedCreators.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
      </div>

      <div className="flex gap-2 justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {isEditing ? "Save" : "Add"}
        </Button>
      </div>
    </form>
  );
}

export function LineItemsCard({
  campaignId,
  lineItems,
  verifiedCreators,
  isDraft,
}: LineItemsCardProps) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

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

  const totalAmount = lineItems.reduce((sum, item) => sum + item.amount, 0);
  const implicitFee = lineItems
    .filter((item) => !item.creatorId)
    .reduce((sum, item) => sum + item.amount, 0);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Line Items</CardTitle>
            <CardDescription>
              {isDraft
                ? "Add, edit, and remove line items for this campaign."
                : "Line items are locked because the campaign is no longer in draft."}
            </CardDescription>
          </div>
          {isDraft && !showForm && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingId(null);
                setShowForm(true);
              }}
            >
              <Plus className="size-3.5 mr-1" />
              Add Line Item
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {lineItems.length > 0 && (
          <div className="border rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">
                    Description
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">
                    Creator
                  </th>
                  <th className="text-right px-4 py-2 font-medium text-muted-foreground">
                    Amount
                  </th>
                  {isDraft && <th className="w-20 px-4 py-2" />}
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item) => (
                  <tr key={item.id} className="border-b last:border-b-0">
                    {editingId === item.id ? (
                      <td colSpan={isDraft ? 4 : 3} className="p-3">
                        <LineItemForm
                          campaignId={campaignId}
                          verifiedCreators={verifiedCreators}
                          initialData={item}
                          onCancel={() => setEditingId(null)}
                        />
                      </td>
                    ) : (
                      <>
                        <td className="px-4 py-3">{item.description}</td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {item.creator?.name || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {formatCurrency(item.amount)}
                        </td>
                        {isDraft && (
                          <td className="px-4 py-3">
                            <div className="flex gap-1 justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => {
                                  setShowForm(false);
                                  setEditingId(item.id);
                                }}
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
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {lineItems.length === 0 && !showForm && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            No line items yet.
            {isDraft && 'Click "Add Line Item" to get started.'}
          </div>
        )}

        {showForm && (
          <LineItemForm
            campaignId={campaignId}
            verifiedCreators={verifiedCreators}
            onCancel={() => setShowForm(false)}
          />
        )}

        {lineItems.length > 0 && (
          <div className="flex justify-end gap-6 pt-2 border-t text-sm">
            {implicitFee > 0 && (
              <div className="text-muted-foreground">
                Platform fee:{" "}
                <span className="font-mono font-medium">
                  {formatCurrency(implicitFee)}
                </span>
              </div>
            )}
            <div>
              Total:{" "}
              <span className="font-mono font-semibold">
                {formatCurrency(totalAmount)}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
