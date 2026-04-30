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
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCreateInvoiceAction } from "@/features/invoices/actions";
import {
  type CreateInvoiceInput,
  createInvoiceSchema,
} from "@/features/invoices/schema";

interface CreateInvoiceFormProps {
  campaigns: { id: string; name: string; currency: string }[];
}

export function CreateInvoiceForm({ campaigns }: CreateInvoiceFormProps) {
  const router = useRouter();

  const form = useForm<CreateInvoiceInput>({
    resolver: zodResolver(createInvoiceSchema) as Resolver<CreateInvoiceInput>,
    defaultValues: {
      campaignId: "",
    },
  });

  const selectedCampaignId = form.watch("campaignId");
  const selectedCurrency =
    campaigns.find((c) => c.id === selectedCampaignId)?.currency ?? "EUR";

  const { executeAsync, isPending } = useAction(adminCreateInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice created and sent to brand");
      router.push("/admin/invoices");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create invoice");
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
          name="campaignId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Campaign</FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select campaign" />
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
          name="amount"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Amount</FieldLabel>
              <MoneyInput
                currency={selectedCurrency}
                min="1"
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
        {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Create & Send Invoice
      </Button>
    </form>
  );
}
