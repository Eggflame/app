"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PLATFORM_FEE_PERCENT } from "@/consts";
import { adminCreateInvoiceAction } from "@/features/invoices/actions";
import {
  type CreateInvoiceInput,
  createInvoiceSchema,
} from "@/features/invoices/schemas";

interface CreateInvoiceFormProps {
  brands: { id: string; name: string }[];
  creators: { id: string; name: string }[];
  campaigns: { id: string; name: string }[];
}

export function CreateInvoiceForm({
  brands,
  creators,
  campaigns,
}: CreateInvoiceFormProps) {
  const router = useRouter();

  const form = useForm<CreateInvoiceInput>({
    resolver: zodResolver(createInvoiceSchema) as Resolver<CreateInvoiceInput>,
    defaultValues: {
      brandId: "",
      creatorId: "",
    },
  });

  const watchAmount = form.watch("amount");
  const platformFee =
    watchAmount && watchAmount > 0
      ? (watchAmount * PLATFORM_FEE_PERCENT) / 100
      : 0;
  const creatorAmount =
    watchAmount && watchAmount > 0 ? watchAmount - platformFee : 0;

  const { executeAsync, isPending } = useAction(adminCreateInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice created and sent to brand");
      router.push("/admin/invoices");
      router.refresh();
    },
    onError: () => {
      toast.error("Failed to create invoice");
    },
  });

  async function onSubmit(values: CreateInvoiceInput) {
    await executeAsync(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-lg space-y-6">
      <FieldGroup>
        <Controller
          control={form.control}
          name="brandId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Brand</FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select brand" />
                </SelectTrigger>
                <SelectContent>
                  {brands.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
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
          name="creatorId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Creator</FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select creator" />
                </SelectTrigger>
                <SelectContent>
                  {creators.map((c) => (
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
          control={form.control}
          name="amount"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Amount (€)</FieldLabel>
              <Input
                type="number"
                step="0.01"
                min="1"
                placeholder="0.00"
                value={field.value ?? ""}
                onChange={(e) =>
                  field.onChange(
                    e.target.value === ""
                      ? undefined
                      : Number.parseFloat(e.target.value),
                  )
                }
              />
              <FieldError errors={[fieldState.error]} />
              {watchAmount && watchAmount > 0 && (
                <div className="text-muted-foreground mt-1 text-xs space-y-0.5">
                  <div>
                    Platform fee ({PLATFORM_FEE_PERCENT}%): €
                    {platformFee.toFixed(2)}
                  </div>
                  <div className="font-medium text-foreground">
                    Creator receives: €{creatorAmount.toFixed(2)}
                  </div>
                </div>
              )}
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="campaignId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>
                Campaign{" "}
                <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Select
                value={field.value ?? ""}
                onValueChange={(v) => field.onChange(v || undefined)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="No campaign" />
                </SelectTrigger>
                <SelectContent>
                  {campaigns.map((c) => (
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
          control={form.control}
          name="description"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>
                Description{" "}
                <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input
                placeholder="e.g. Campaign deliverables for March"
                {...field}
                value={field.value ?? ""}
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="dueDate"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>
                Due Date{" "}
                <span className="text-muted-foreground">
                  (optional, defaults to 30 days)
                </span>
              </FieldLabel>
              <DatePickerInput
                value={
                  field.value instanceof Date
                    ? field.value.toISOString().split("T")[0]
                    : field.value || ""
                }
                onChange={(iso) => {
                  field.onChange(iso ? new Date(`${iso}T00:00:00`) : undefined);
                }}
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
      </FieldGroup>

      <Button type="submit" disabled={isPending}>
        {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Create & Send Invoice
      </Button>
    </form>
  );
}
