"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { DatePickerInput } from "@/components/ui/date-picker";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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

interface CreateInvoiceModalContentProps {
  onSuccess?: () => void;
  entityOptions: {
    campaigns: { id: string; name: string; currency: string }[];
  };
}

export const CreateInvoiceModalContent = forwardRef(
  ({ onSuccess, entityOptions }: CreateInvoiceModalContentProps, ref) => {
    const router = useRouter();
    const descriptionInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<CreateInvoiceInput>({
      resolver: zodResolver(
        createInvoiceSchema,
      ) as Resolver<CreateInvoiceInput>,
      defaultValues: {
        campaignId: "",
        amount: undefined,
        description: "",
      },
    });

    const { execute, status } = useAction(adminCreateInvoiceAction, {
      onSuccess: () => {
        toast.success("Invoice created successfully");
        onSuccess?.();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create invoice");
      },
    });

    useEffect(() => {
      descriptionInputRef.current?.focus();
    }, []);

    const selectedCampaignId = form.watch("campaignId");
    const selectedCurrency =
      entityOptions.campaigns.find((c) => c.id === selectedCampaignId)
        ?.currency ?? "EUR";

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit((values) => execute(values))(),
      isPending: status === "executing",
    }));

    return (
      <div className="space-y-4">
        <Controller
          name="description"
          control={form.control}
          render={({ field, fieldState }) => (
            <div className="pb-3 border-b">
              <input
                {...field}
                ref={(e) => {
                  field.ref(e);
                  descriptionInputRef.current = e;
                }}
                placeholder="Invoice description..."
                className="w-full bg-transparent text-xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/40 outline-none"
              />
              <FieldError errors={[fieldState.error]} />
            </div>
          )}
        />

        <div className="grid grid-cols-2 gap-3">
          <Controller
            name="amount"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Amount
                </FieldLabel>
                <MoneyInput
                  currency={selectedCurrency}
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value === "" ? 0 : Number(e.target.value),
                    )
                  }
                  onBlur={field.onBlur}
                  ref={field.ref}
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="dueDate"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Due Date
                </FieldLabel>
                <DatePickerInput
                  value={
                    field.value instanceof Date
                      ? field.value.toISOString().split("T")[0]
                      : (field.value ?? "")
                  }
                  onChange={field.onChange}
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="campaignId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field
                data-invalid={fieldState.invalid}
                className="gap-1.5 col-span-2"
              >
                <FieldLabel className="text-xs text-muted-foreground">
                  Campaign
                </FieldLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger className="h-8 w-full transition-none">
                    <SelectValue placeholder="Select campaign" />
                  </SelectTrigger>
                  <SelectContent>
                    {entityOptions.campaigns.map((campaign) => (
                      <SelectItem key={campaign.id} value={campaign.id}>
                        {campaign.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </div>
      </div>
    );
  },
);

CreateInvoiceModalContent.displayName = "CreateInvoiceModalContent";
